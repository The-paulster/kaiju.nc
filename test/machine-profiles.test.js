const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getFormattingOptions, formatDocumentText } = require("../src/kaijuReconstructor/formatter");
const { getSenseOptions } = require("../src/kaijuSense/options");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getAlertOptions } = require("../src/kaijuAlert/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { registerMachineProfileEditor, renderMachineProfilesHtml } = require("../src/kaijuMachineMode/machineProfileEditor");

function setup() {
	configurationValues.clear();
	const stored = new Map();
	const context = { subscriptions: [], workspaceState: {
		get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
		update: async (key, value) => stored.set(key, value)
	} };
	machine.initializeMachineMode(context);
	return context;
}
function profile(id, options = {}) {
	return { ...machine.GENERIC_MACHINE_PROFILE, id, label: id, machineMode: "latheRadius", gCodeDialectId: "dmgMori", ...options };
}

test("work-offset defaults are shared and program overrides survive machine changes and reset", async () => {
	const context = setup();
	const document = makeDocument("G54 G0 X0\nG55 G0 X0", {uri: "offsets.nc"});
	const workReferenceShift = { x: 10, y: -20, z: 320 };
	await machine.saveMachineProfiles(document, [
		profile("first", { workReferenceShift, workOffsets: { G55: { x: 100, c: 90 } } }),
		profile("second", { workReferenceShift: undefined, workOffsets: { G55: { x: -50 } } })
	]);
	await machine.setMachineProfile(document, "first");
	assert.equal(getVisionOptions(document).workOffsets.G55.x, 100);
	assert.equal(getChronobladeOptions(document).workOffsets.G55.c, 90);
	assert.equal(getVisionOptions(document, {workOffsets: {G55: {x: 0}}}).workOffsets.G55.x, 0);
	await machine.saveDocumentWorkOffsets(document, {G55: {x: 25, c: -90}});
	for (const getOptions of [getVisionOptions, getChronobladeOptions, getSenseOptions]) {
		assert.deepEqual(getOptions(document).workReferenceShift, workReferenceShift);
	}
	await machine.setMachineProfile(document, "second");
	machine.initializeMachineMode(context);
	assert.equal(getVisionOptions(document).workOffsets.G55.x, 25);
	assert.equal(getChronobladeOptions(document).workOffsets.G55.x, 25);
	assert.deepEqual(getVisionOptions(document).workReferenceShift, { x: 0, y: 0, z: 0 });
	await machine.saveDocumentWorkOffsets(document, undefined);
	assert.equal(getChronobladeOptions(document).workOffsets.G55.x, -50);
	await context.workspaceState.update("kaijuVision.workOffsetsByDocument", {"offsets.nc": {G55: {x: 77}}});
	assert.equal(getChronobladeOptions(document).workOffsets.G55.x, 77);
	await machine.saveDocumentWorkOffsets(document, undefined);
	assert.equal(getChronobladeOptions(document).workOffsets.G55.x, -50);
	for (const workOffsets of [{G60: {x: 1}}, {G54: {c: NaN}}, {G54: {x: "1"}}, null]) assert.throws(() => machine.normalizeMachineProfiles([profile("bad", {workOffsets})]));
	for (const workReferenceShift of [{ x: "10" }, { y: Infinity }, { c: 90 }, null]) {
		assert.throws(() => machine.normalizeMachineProfiles([profile("bad", { workReferenceShift })]), /Shared work reference shift/);
	}
});

test("default machines apply to unassigned code while saved machine selections survive reopen and default changes", async () => {
	const context = setup();
	const document = makeDocument("G1 X10", { uri: "saved-machine.nc" });
	await machine.saveMachineProfiles(document, [profile("turner"), profile("mill", { machineMode: "mill", gCodeDialectId: "fanucIso" })]);
	await machine.setDefaultMachineProfile(document, "turner");
	assert.equal(machine.getMachineModeForDocument(document).profile.id, "latheRadius");
	assert.equal(machine.getMachineModeForDocument(document).gCodeDialectId, "dmgMori");
	await machine.setMachineProfile(document, "turner");
	await machine.setDefaultMachineProfile(document, "mill");
	machine.initializeMachineMode(context);
	const reopened = makeDocument("G1 X10", { uri: "saved-machine.nc" });
	assert.equal(machine.getMachineModeForDocument(reopened).machineProfile.id, "turner");
	assert.equal(machine.getMachineModeForDocument(makeDocument("G1 X10", { uri: "new-machine.nc" })).machineProfile.id, "mill");
	await machine.setGCodeDialect(reopened, "fanucIso");
	assert.equal(machine.getMachineModeForDocument(reopened).machineProfile.id, "turner");
	assert.equal(machine.getMachineModeForDocument(reopened).gCodeDialectId, "fanucIso");
	await machine.setMachineProfile(reopened, "turner");
	assert.equal(machine.getMachineModeForDocument(reopened).gCodeDialectId, "dmgMori");
});

test("legacy selections keep their type and settings until a named machine is applied", async () => {
	setup();
	const document = makeDocument("G1 X10");
	configurationValues.set("kaijuNC.sense.rapidRate", 1234);
	await machine.setMachineMode(document, "mill");
	await machine.saveMachineProfiles(document, [profile("turner")]);
	await machine.setDefaultMachineProfile(document, "turner");
	assert.equal(machine.getMachineModeForDocument(document).profile.id, "mill");
	assert.equal(machine.getMachineModeForDocument(document).machineProfile.id, "generic");
	assert.equal(getSenseOptions(document).rapidRate, 1234);
	await machine.setMachineProfile(document, "turner");
	assert.equal(machine.getMachineModeForDocument(document).profile.id, "latheRadius");
	await machine.setMachineMode(document, "latheDiameter");
	assert.equal(machine.getMachineModeForDocument(document).machineSettings, undefined);
});

test("a G-code override retains a machine inherited from the default profile", async () => {
	const context = setup();
	const document = makeDocument("G0 X10", { uri: "inherited-machine.nc" });
	await machine.saveMachineProfiles(document, [profile("shop", {rapidRate: 321, workOffsets: {G54: {z: -100}}}), profile("other")]);
	await machine.setDefaultMachineProfile(document, "shop");
	await machine.setGCodeDialect(document, "fanucIso");
	machine.initializeMachineMode(context);
	const reopened = makeDocument("G0 X10", {uri: "inherited-machine.nc"});
	assert.equal(machine.getMachineModeForDocument(reopened).machineProfile.id, "shop");
	assert.equal(getVisionOptions(reopened).rapidRate, 321);
	assert.equal(getChronobladeOptions(reopened).workOffsets.G54.z, -100);
	assert.equal(machine.getMachineModeForDocument(reopened).gCodeDialectId, "fanucIso");
	await machine.setDefaultMachineProfile(reopened, "other");
	assert.equal(machine.getMachineModeForDocument(reopened).machineProfile.id, "shop");
});

test("Vision retains its chosen plane on machine setting edits and resets it on a type change", async () => {
	const context = setup();
	const document = makeDocument("G0 X10", {uri: "view-profile.nc"});
	await machine.saveMachineProfiles(document, [profile("shop")]);
	await machine.setMachineProfile(document, "shop");
	const path = require("node:path"), fs = require("node:fs"), Module = require("node:module");
	const filename = path.resolve(__dirname, "../src/kaijuVision/webview.js");
	const mod = new Module(filename, module); mod.filename = filename; mod.paths = Module._nodeModulePaths(path.dirname(filename));
	mod._compile(fs.readFileSync(filename, "utf8") + `\nmodule.exports = {
		initialize(context, state) { visionContext = context; visionState = state; },
		refresh: resetVisionPlaneForMachineMode, state: () => visionState
	};`, filename);
	mod.exports.initialize(context, {documentUriText: document.uri.toString(), mode: "whole", playbackLocked: true,
		options: {...getVisionOptions(document), plane: "xy"}});
	await machine.saveMachineProfiles(document, [profile("shop", {rapidRate: 321, workOffsets: {G54: {z: -100}}})]);
	await mod.exports.refresh(document);
	assert.equal(mod.exports.state().options.plane, "xy");
	assert.equal(mod.exports.state().options.rapidRate, 321);
	assert.equal(mod.exports.state().options.workOffsets.G54.z, -100);
	await machine.saveMachineProfiles(document, [profile("shop", {machineMode: "mill"})]);
	await mod.exports.refresh(document);
	assert.equal(mod.exports.state().options.plane, "xy");
	mod.exports.state().options.plane = "yz";
	await machine.saveMachineProfiles(document, [profile("shop", {machineMode: "latheRadius"})]);
	await mod.exports.refresh(document);
	assert.equal(mod.exports.state().options.plane, "zx");
});

test("explicitly choosing Generic Machine as default uses its displayed settings", async () => {
	setup();
	const document = makeDocument("G1 X10");
	configurationValues.set("kaijuNC.sense.rapidRate", 1234);
	assert.equal(getSenseOptions(document).rapidRate, 1234);
	await machine.setDefaultMachineProfile(document, "generic");
	assert.equal(getSenseOptions(document).rapidRate, 10000);
});

test("a removed controller leaves the machine editable but must be replaced before saving", () => {
	setup();
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile("orphan", { gCodeDialectId: "removed-controller" })]);
	assert.equal(machine.getMachineProfiles(makeDocument("G1 X10")).find(item => item.id === "orphan").gCodeDialectId, "removed-controller");
	assert.throws(() => machine.normalizeMachineProfiles([profile("orphan", { gCodeDialectId: "removed-controller" })]), /unavailable/);
});

test("machine behavior reaches all motion consumers and ignores obsolete report timing overrides", async () => {
	setup();
	const document = makeDocument("G0 X10 C0\nG98 G1 H720 F100\nM46\nG1 C0");
	await machine.saveMachineProfiles(document, [profile("continuous", { rapidRate: 20000, toolChangeSeconds: 8, extraStationSeconds: 1.5,
		cAxisCoordinates: "continuous", cAxisResetOnDisable: false })]);
	await machine.setMachineProfile(document, "continuous");
	for (const options of [getSenseOptions(document), getVisionOptions(document), getAlertOptions(document), getChronobladeOptions(document)]) {
		assert.equal(options.cAxisCoordinates, "continuous");
		assert.equal(options.cAxisResetOnDisable, false);
		assert.equal(options.gCodeDialectId, "dmgMori");
	}
	for (const options of [getSenseOptions(document), getVisionOptions(document), getChronobladeOptions(document)]) assert.equal(options.rapidRate, 20000);
	assert.equal(getChronobladeOptions(document).toolChangeSeconds, 8);
	assert.equal(getChronobladeOptions(document, { rapidRate: 500 }).rapidRate, 20000);
	configurationValues.set("kaijuNC.chronoblade.timingProfiles", [{ name: "Measured", rapidRate: 999 }]);
	assert.equal(getChronobladeOptions(document, { timingProfile: "Measured" }).rapidRate, 20000);
	const vision = motion.analyzeVisionRange(document, undefined, getVisionOptions(document));
	const rows = vision.rows.filter(row => row.type === "motion" && row.motionCode === 1);
	assert.equal(rows[0].end.c, 720);
	assert.equal(rows[1].start.c, 720);
	assert.equal(rows[1].end.c, 0);
	assert.equal(vision.positionEvents.length, 1);
	assert.equal(vision.positionEvents[0].position.c, 720);
	const wrapped = motion.analyzeVisionRange(document, undefined, { ...getVisionOptions(document), cAxisCoordinates: "wrapped", cAxisResetOnDisable: true });
	assert.equal(wrapped.rows.filter(row => row.type === "motion" && row.motionCode === 1)[0].end.c, 0);
	assert.equal(wrapped.positionEvents.length, 1);
});

test("profile validation rejects collisions, missing controllers, invalid numbers, and preserves false and zero", () => {
	setup();
	for (const value of [[profile("generic")], [profile("same"), profile("same")], [profile("bad", { rapidRate: -1 })],
		[profile("bad", { label: " " })], [profile("bad", { gCodeDialectId: "missing" })], [profile("bad", { toolChangeSeconds: null })]]) {
		assert.throws(() => machine.normalizeMachineProfiles(value));
	}
	const result = machine.normalizeMachineProfiles([profile("zero", { rapidRate: 0, cAxisResetOnDisable: false })]);
	assert.equal(result[0].rapidRate, 0);
	assert.equal(result[0].cAxisResetOnDisable, false);
});

function runPage(data) {
	const html = renderMachineProfilesHtml(data);
	const dataStart = html.indexOf('id="profileData">') + 'id="profileData">'.length;
	const dataEnd = html.indexOf('</script>', dataStart);
	const start = html.lastIndexOf('<script nonce=');
	const scriptStart = html.indexOf('>', start) + 1;
	const script = html.slice(scriptStart, html.indexOf('</script>', scriptStart));
	new Function(script);
	const elements = new Map();
	function element() {
		return { value: '', checked: false, disabled: false, children: [], handlers: {}, parentElement: {}, parts: {},
			classList: { toggle() {} }, append(...children) { this.children.push(...children); }, setAttribute(name, value) { this[name] = value; },
			getAttribute(name) { return this[name] === undefined ? null : this[name]; }, hasAttribute(name) { return this[name] !== undefined; },
			querySelector(selector) { return this.parts[selector] || (this.parts[selector] = element()); }, querySelectorAll() { return []; },
			replaceChildren() { this.children = []; }, addEventListener(type, listener) { this.handlers[type] = listener; },
			focus() {}, reportValidity() { return true; } };
	}
	const document = { getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); }, createElement: element, body: element() };
	document.getElementById('profileData').textContent = html.slice(dataStart, dataEnd);
	const messages = [], listeners = {};
	vm.runInNewContext(script, { document, window: { addEventListener: (type, listener) => { listeners[type] = listener; } }, acquireVsCodeApi: () => ({ postMessage: message => messages.push(message) }) });
	return { html, elements, messages, listeners };
}

test("percent profile settings survive persistence, honor false, and default off for legacy profiles", async () => {
	const context = setup();
	const document = makeDocument("O1000\nM30", { uri: "percent-profile.nc" });
	const legacy = profile("legacy"); delete legacy.requiresPercentDelimiters;
	assert.equal(machine.normalizeMachineProfiles([legacy])[0].requiresPercentDelimiters, false);
	assert.throws(() => machine.normalizeMachineProfiles([profile("bad", { requiresPercentDelimiters: "true" })]));
	assert.equal(getFormattingOptions(document).addPercentDelimiters, false);
	await machine.saveMachineProfiles(document, [profile("wrapped", { requiresPercentDelimiters: true }), legacy]);
	await machine.setMachineProfile(document, "wrapped");
	machine.initializeMachineMode(context);
	assert.equal(getFormattingOptions(document).addPercentDelimiters, true);
	assert.equal(getFormattingOptions(document, { addPercentDelimiters: false }).addPercentDelimiters, false);
	const { decomposeDocument } = require("../src/kaijuDecomposition");
	const trace = await decomposeDocument(document, { promptForUnknownMacros: false });
	assert.ok(!trace.text.split(/\r?\n/).includes("%"));
	for (const entry of trace.decompositionLines) {
		assert.equal(trace.text.split(/\r?\n/)[entry.lineNumber - 1], entry.line);
	}
	await machine.setMachineProfile(document, "legacy");
	assert.equal(getFormattingOptions(document).addPercentDelimiters, false);
});

test("percent checkbox loads, copies, and saves independent machine settings", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("source")], dialects: [{ id: "dmgMori", label: "DMG MORI" }], currentId: "source", defaultId: "generic" });
	assert.ok(page.html.includes('Requires % delimiters'));
	const node = id => page.elements.get(id);
	assert.equal(node('requiresPercentDelimiters').checked, false);
	node('requiresPercentDelimiters').checked = true;
	node('requiresPercentDelimiters').handlers.input();
	node('copyProfile').onclick(); node('newName').value = 'Copy'; node('createProfile').onclick();
	assert.equal(node('requiresPercentDelimiters').checked, true);
	node('requiresPercentDelimiters').checked = false;
	node('requiresPercentDelimiters').handlers.input();
	node('save').onclick();
	assert.equal(page.messages[0].profiles.find(profile => profile.id === 'source').requiresPercentDelimiters, true);
	assert.equal(page.messages[0].profiles.find(profile => profile.id === page.messages[0].selectedId).requiresPercentDelimiters, false);
});

test("machine timing lists normalize M codes and charge every executed occurrence", async () => {
	setup();
	const document = makeDocument("#100=0\nWHILE [#100 LT 2] DO1\nM86\n#100=#100+1\nEND1");
	await machine.saveMachineProfiles(document, [profile("timed", { customTimes: { m086: 3, M05: 0 } })]);
	await machine.setMachineProfile(document, "timed");
	const options = getChronobladeOptions(document);
	assert.deepEqual(options.customEventTimes, { M86: 3, M5: 0 });
	const result = motion.analyzeChronobladeRange(document, undefined, { ...options, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) });
	assert.equal(result.summary.otherTimeSeconds, 6);
	assert.equal(result.rows.filter(row => row.type === "other").length, 2);
	configurationValues.set("kaijuNC.chronoblade.timingProfiles", [{ name: "Measured", rapidRate: 999, customTimes: { M05: 4 } }]);
	assert.deepEqual(getChronobladeOptions(document, { timingProfile: "Measured" }).customEventTimes, { M86: 3, M5: 0 });
	for (const customTimes of [{ M05: 1, M5: 2 }, { G1: 1 }, { M86: -1 }, { M86: null }]) assert.throws(() => machine.normalizeMachineProfiles([profile("bad", { customTimes })]));
	const legacy = profile("legacy"); delete legacy.customTimes; delete legacy.requiresSemicolons;
	const normalized = machine.normalizeMachineProfiles([legacy])[0];
	assert.deepEqual(normalized.customTimes, {});
	assert.equal(normalized.requiresSemicolons, false);
});

test("machine semicolon settings reach Reconstructor while explicit command overrides remain available", async () => {
	setup();
	const document = makeDocument("G1 X10 (cut)");
	await machine.saveMachineProfiles(document, [profile("semicolon", { requiresSemicolons: true }), profile("plain", { requiresSemicolons: false })]);
	await machine.setMachineProfile(document, "semicolon");
	assert.equal(getFormattingOptions(document).autoSemicolon, true);
	assert.match(formatDocumentText("G1 X10 (cut)", getFormattingOptions(document)), /;\s*\(cut\)/);
	assert.equal(getFormattingOptions(document, { autoSemicolon: false }).autoSemicolon, false);
	await machine.setMachineProfile(document, "plain");
	assert.equal(getFormattingOptions(document).autoSemicolon, false);
});

test("Timing tab supports add/remove entries and independent copies without exposing a document path", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("source", { customTimes: { M86: 2 } })], dialects: [{ id: "dmgMori", label: "DMG MORI" }],
		currentId: "source", defaultId: "generic", program: "C:/private/source.nc" });
	assert.ok(!page.html.includes("C:/private/source.nc"));
	assert.ok(!page.html.includes('id="program"'));
	const node = id => page.elements.get(id);
	node('timingTab').onclick();
	assert.equal(node('machinePane').hidden, true);
	assert.equal(node('timingPane').hidden, false);
	node('addTiming').onclick();
	let row = node('customTimes').children[1];
	row.children[0].value = 'M05'; row.children[0].handlers.input();
	row.children[1].value = '3'; row.children[1].handlers.input();
	node('requiresSemicolons').checked = true; node('requiresSemicolons').handlers.input();
	node('copyProfile').onclick(); node('newName').value = 'Copy'; node('createProfile').onclick();
	row = node('customTimes').children[1]; row.children[1].value = '7'; row.children[1].handlers.input();
	node('save').onclick();
	const output = page.messages[0].profiles;
	assert.deepEqual(JSON.parse(JSON.stringify(output.find(profile => profile.id === 'source').customTimes)), { M86: 2, M5: 3 });
	assert.equal(output.find(profile => profile.id === page.messages[0].selectedId).customTimes.M5, 7);
	assert.equal(output.find(profile => profile.id === page.messages[0].selectedId).requiresSemicolons, true);
	page.listeners.message({ data: { type: 'saved', currentId: 'source', defaultId: 'generic' } });
	node('customTimes').children[1].children[3].onclick();
	assert.equal(node('customTimes').children.length, 1);
	node('addTiming').onclick(); row = node('customTimes').children[1];
	row.children[0].value = 'M086'; row.children[0].handlers.input();
	node('save').onclick();
	assert.equal(page.messages.length, 1);
	assert.match(node('notice').textContent, /Duplicate/);
});

test("generated page creates independent copies, selects their controller, and submits save and use actions", () => {
	setup();
	const source = profile("source", { label: 'Machine </script><script>bad()</script>', rapidRate: 2222,
		shortName: "Lathe 3", checked: { onMachine: true }, revision: 4, control: "FANUC 0i" });
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, source], dialects: [{ id: "fanucIso", label: "FANUC / ISO" }, { id: "dmgMori", label: "DMG MORI" }],
		currentId: "source", defaultId: "generic", program: "source.nc" });
	assert.ok(!page.html.includes('<script>bad()'));
	const node = id => page.elements.get(id);
	node('newProfile').onclick();
	node('copyFrom').value = "source"; node('newName').value = "Copied machine"; node('createProfile').onclick();
	assert.equal(node('rapidRate').value, 2222);
	assert.equal(node('gCodeDialectId').value, "dmgMori");
	node('rapidRate').value = "3333"; node('rapidRate').handlers.input();
	node('rapidX').value = "600"; node('rapidX').handlers.input();
	node('rapidC').value = "360"; node('rapidC').handlers.input();
	node('rotaryFeedRule').value = "scaledDegrees"; node('rotaryFeedRule').handlers.input();
	assert.equal(node('rotaryFeedScale').parentElement.hidden, false);
	node('rotaryFeedScale').value = "2"; node('rotaryFeedScale').handlers.input();
	node('turretStationCount').value = "12"; node('turretStationCount').handlers.input();
	node('startupPlane').value = "xz"; node('startupPlane').handlers.input();
	node('cssSurfaceSpeedUnit').value = "sfm"; node('cssSurfaceSpeedUnit').handlers.input();
	node('offsetsTab').onclick(); assert.equal(node('offsetsPane').hidden, false);
	node('offset-G55-x').value = "-100"; node('offset-G55-x').handlers.input();
	node('offset-G55-c').value = "90"; node('offset-G55-c').handlers.input();
	for (const [axis, value] of [["X", "10"], ["Y", "-20"], ["Z", "320"]]) {
		node(`workShift${axis}`).value = value;
		node(`workShift${axis}`).handlers.input();
	}
	node('use').onclick();
	assert.equal(page.messages[0].type, "use");
	assert.equal(page.messages[0].profiles.find(profile => profile.id === "source").rapidRate, 2222);
	assert.equal(page.messages[0].profiles.find(profile => profile.id === page.messages[0].selectedId).rapidRate, 3333);
	const copied = page.messages[0].profiles.find(profile => profile.id === page.messages[0].selectedId);
	assert.equal(copied.rapidRates.x, 600); assert.equal(copied.rapidRates.c, 360);
	assert.deepEqual([copied.shortName, copied.checked, copied.revision, copied.control], [undefined, undefined, undefined, "FANUC 0i"], "a copy is another machine");
	assert.equal(copied.rotaryFeedScale, 2); assert.equal(copied.turretStationCount, 12);
	assert.equal(copied.startupPlane, "xz"); assert.equal(copied.cssSurfaceSpeedUnit, "sfm");
	assert.equal(copied.workOffsets.G55.x, -100); assert.equal(copied.workOffsets.G55.c, 90);
	assert.equal(copied.workReferenceShift.x, 10);
	assert.equal(copied.workReferenceShift.y, -20);
	assert.equal(copied.workReferenceShift.z, 320);
	assert.equal(page.messages[0].profiles.find(profile => profile.id === "source").workReferenceShift.z, 0);
	assert.equal(page.messages[0].profiles.find(profile => profile.id === "source").workOffsets.G55, undefined);
	assert.equal(page.messages[0].profiles.find(profile => profile.id === "source").rapidRates.x, null);
	page.listeners.message({ data: { type: "saved", currentId: page.messages[0].selectedId, defaultId: "generic", notice: "Saved" } });
	// One current machine: there is no separate per-program or default button.
	assert.doesNotMatch(page.html, /id="default"|Use for this program|Set as default/);
	assert.match(page.html, /<button id="use"[^>]*>Use this machine<\/button>/);
	page.listeners.message({ data: { type: "error", notice: "Failed to save" } });
	assert.equal(node('notice').textContent, "Failed to save");
	assert.equal(node('use').disabled, false);
});

test("Use this machine makes it the current machine for every program, whichever editor is active", async () => {
	const context = setup();
	const source = makeDocument("G1 X10", { uri: "source-editor.nc" });
	const other = makeDocument("G1 X10", { uri: "other-editor.nc" });
	let open, receive;
	vscode.commands = { registerCommand(id, callback) { open = callback; return { dispose() {} }; } };
	vscode.ViewColumn = { Beside: 2 };
	vscode.window.activeTextEditor = { document: source };
	vscode.window.createWebviewPanel = () => ({ onDidDispose() {}, dispose() {}, webview: { onDidReceiveMessage(callback) { receive = callback; }, postMessage: async () => true } });
	registerMachineProfileEditor(context);
	open();
	vscode.window.activeTextEditor = { document: other };
	await receive({ type: "use", selectedId: "test-machine", profiles: [profile("test-machine")] });
	assert.equal(machine.getMachineModeForDocument(source).machineProfile.id, "test-machine");
	assert.equal(machine.getMachineModeForDocument(other).machineProfile.id, "test-machine");
});

test("the Cycles tab edits the machine's peck clearance and chip-break retract", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2", { machineMode: "mill", gCodeDialectId: "fanucIso", peckClearance: 0.8 })],
		dialects: [{ id: "fanucIso", label: "FANUC / ISO" }], currentId: "vf2", defaultId: "vf2" });
	const node = id => page.elements.get(id);
	assert.match(page.html, /<h2>Cycle parameters<\/h2>/);
	assert.equal(node('peckClearance').value, 0.8);
	assert.equal(node('chipBreakRetract').value, 0.5, "the FANUC-style default");
	node('chipBreakRetract').value = "0.25"; node('chipBreakRetract').handlers.input();
	node('use').onclick();
	const sent = page.messages[0].profiles.find(entry => entry.id === "vf2");
	assert.equal(sent.chipBreakRetract, 0.25);
	assert.equal(sent.peckClearance, 0.8);
	assert.deepEqual(machine.normalizeMachineProfiles([sent])[0].chipBreakRetract, 0.25);
});

test("a lathe's Cycles tab edits how early a thread pass pulls out, and a mill's doesn't show it", () => {
	setup();
	const open = machineMode => runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("own", { machineMode, gCodeDialectId: "fanucIso" })],
		dialects: [{ id: "fanucIso", label: "FANUC / ISO" }], currentId: "own", defaultId: "own" });
	assert.equal(open("mill").elements.get("threadFields").hidden, true);
	const page = open("latheDiameter"), node = page.elements.get("threadPullOut");
	assert.equal(page.elements.get("threadFields").hidden, false);
	assert.equal(node.value, 1, "one lead");
	node.value = "0"; node.handlers.input();
	page.elements.get("use").onclick();
	const [saved] = machine.normalizeMachineProfiles([page.messages[0].profiles.find(entry => entry.id === "own")]);
	assert.equal(saved.threadPullOut, 0, "no pull-out");
	assert.throws(() => machine.normalizeMachineProfiles([{ ...saved, threadPullOut: -1 }]), /threadPullOut must be a non-negative number/);
	// Machines saved before the setting existed get the usual lead.
	assert.equal(machine.normalizeMachineProfiles([{ ...saved, threadPullOut: undefined }])[0].threadPullOut, 1);
});

test("the Safety tab's minimum tool change Z can be negative or blank", () => {
	setup();
	for (const [typed, saved] of [["-50", -50], ["", null]]) {
		const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2", { toolChangeZ: 100 })],
			dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "vf2", defaultId: "vf2" });
		page.elements.get('safetyTab').onclick();
		assert.equal(page.elements.get('safetyPane').hidden, false);
		const node = page.elements.get('toolChangeZ');
		assert.equal(node.value, 100);
		node.value = typed; node.handlers.input();
		page.elements.get('use').onclick();
		const sent = page.messages.at(-1).profiles.find(entry => entry.id === "vf2");
		assert.equal(sent.toolChangeZ, saved);
		assert.equal(machine.normalizeMachineProfiles([sent])[0].toolChangeZ, saved);
	}
});

test("the Safety tab checks tool change Z in the active offset, one chosen offset, or machine coordinates", () => {
	setup();
	const data = { profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2")], dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "vf2", defaultId: "vf2" };
	const choices = [...renderMachineProfilesHtml(data).match(/<select id="toolChangeZFrame"[\s\S]*?<\/select>/)[0].matchAll(/value="([^"]+)"/g)].map(match => match[1]);
	assert.deepEqual(choices, ["work", "G54", "G55", "G56", "G57", "G58", "G59", "machine"]);
	const page = runPage(data);
	const node = page.elements.get('toolChangeZFrame');
	assert.equal(node.value, "work", "a machine without a choice measures in the active offset");
	node.value = "G54"; node.handlers.input();
	page.elements.get('use').onclick();
	assert.equal(machine.normalizeMachineProfiles(page.messages[0].profiles)[0].toolChangeZFrame, "G54");
});

test("opened from an example with its own machine, the page says whose machines it edits", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2")], dialects: [{ id: "dmgMori", label: "DMG" }],
		currentId: "vf2", defaultId: "vf2", notice: "This KAIJU example brings its own machine, KAIJU safety example lathe." });
	assert.match(page.elements.get('notice').textContent, /brings its own machine/);
	assert.equal(page.elements.get('heading').textContent, "vf2", "the user's current machine is selected");
});

test("the Safety tab validates its bounds and saves the configured checks", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("shop", { machineMode: "mill" })],
		dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "shop", defaultId: "shop" });
	const node = id => page.elements.get(id);
	const edit = (id, value) => { node(id).value = value; node(id).handlers.input(); };
	node('safetyTab').onclick();
	assert.equal(node('warnMillSpindleStoppedField').hidden, false);
	assert.equal(node('warnLiveToolStoppedField').hidden, true);
	edit('toolChangeZ', '200');
	edit('toolChangeMaxZ', '150');
	node('use').onclick();
	assert.equal(page.messages.length, 0);
	assert.match(node('notice').textContent, /Minimum Z/);
	edit('toolChangeZ', '100');
	edit('toolChangeZFrame', 'machine');
	edit('maxCuttingFeed', '600');
	edit('cuttingFeedUnits', 'inch');
	edit('spindleWarningRpm', '3200');
	node('warnMillSpindleStopped').checked = true;
	node('warnMillSpindleStopped').handlers.input();
	node('use').onclick();
	const [saved] = machine.normalizeMachineProfiles(page.messages[0].profiles);
	assert.equal(saved.toolChangeZ, 100);
	assert.equal(saved.toolChangeMaxZ, 150);
	assert.equal(saved.toolChangeZFrame, "machine");
	assert.equal(saved.maxCuttingFeed, 600);
	assert.equal(saved.cuttingFeedUnits, "inch");
	assert.equal(saved.spindleWarningRpm, 3200);
	assert.equal(saved.warnMillSpindleStopped, true);
});

test("the Safety tab offers the CSS limit check on a lathe with a code for constant surface speed", () => {
	setup();
	const hidden = options => runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("shop", options)],
		dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "shop", defaultId: "shop" }).elements.get('requireCssLimitField').hidden;
	for (const gCodeDialectId of ["fanucIso", "dmgMori"]) {
		assert.equal(hidden({ machineMode: "latheDiameter", gCodeDialectId }), false);
		assert.equal(hidden({ machineMode: "auto", gCodeDialectId }), false);
		assert.equal(hidden({ machineMode: "mill", gCodeDialectId }), true);
	}
	assert.equal(hidden({ machineMode: "latheDiameter", bindings: { lathe: { "spindle.constantSurfaceSpeed": null } } }), true);
});

test("the Machine tab's usable macros are text, tidied when saved", () => {
	setup();
	for (const [typed, saved] of [["1-33,100-199 , 1001-", "1-33, 100-199, 1001-"], ["", ""]]) {
		const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2", { usableMacros: "100-199" })],
			dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "vf2", defaultId: "vf2" });
		const node = page.elements.get('usableMacros');
		assert.equal(node.value, "100-199");
		node.value = typed; node.handlers.input();
		page.elements.get('use').onclick();
		const sent = page.messages.at(-1).profiles.find(entry => entry.id === "vf2");
		assert.equal(sent.usableMacros, typed);
		assert.equal(machine.normalizeMachineProfiles([sent])[0].usableMacros, saved);
	}
});

test("on the page, editing a duplicate's codes leaves the original's alone, and switching built-in sets back restores edits", () => {
	setup();
	const source = profile("source", { machineMode: "mill", gCodeDialectId: "fanucIso", bindings: { mill: { "transform.rotationOn": { letter: "G", code: 168, requiredWords: [] } } } });
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, source], dialects: [{ id: "fanucIso", label: "FANUC / ISO" }, { id: "dmgMori", label: "DMG MORI" }], currentId: "source", defaultId: "source" });
	const node = id => page.elements.get(id);
	const type = value => node("controlsPane").handlers.change({ target: {
		getAttribute: () => null,
		closest: () => ({ value, getAttribute: name => ({ "data-operation": "transform.rotationOn", "data-mode": "mill" })[name] })
	} });
	const codesOf = message => Object.fromEntries(machine.normalizeMachineProfiles(JSON.parse(JSON.stringify(message.profiles)))
		.map(entry => [entry.label, machine.getMachineCodes(entry).bindings.mill["transform.rotationOn"].code]));
	assert.match(node("controlsBody").innerHTML, /value="G168"/);
	node("copyProfile").onclick(); node("newName").value = "Copy"; node("createProfile").onclick();
	type("G268");
	node("save").onclick();
	assert.deepEqual(codesOf(page.messages[0]), { source: 168, Copy: 268 });
	page.listeners.message({ data: { type: "saved", currentId: "source", defaultId: "source", notice: "Saved" } });
	node("gCodeDialectId").value = "dmgMori"; node("gCodeDialectId").handlers.input();
	assert.match(node("controlsBody").innerHTML, /value="G68"/);
	node("gCodeDialectId").value = "fanucIso"; node("gCodeDialectId").handlers.input();
	assert.match(node("controlsBody").innerHTML, /value="G268"/);
});

test("Delete asks first, never offers Generic, and removes the machine on save", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("one"), profile("two")], dialects: [{ id: "dmgMori", label: "DMG MORI" }], currentId: "one", defaultId: "one" });
	const node = id => page.elements.get(id);
	node("deleteProfile").onclick();
	assert.equal(node("deleteForm").hidden, false);
	assert.match(node("deleteText").textContent, /Delete one .*Generic Machine becomes current/);
	node("cancelDelete").onclick();
	assert.equal(node("deleteForm").hidden, true);
	node("deleteProfile").onclick(); node("confirmDelete").onclick();
	assert.equal(node("deleteProfile").disabled, true, "Generic is selected now and can't be deleted");
	assert.equal(page.messages.length, 0, "nothing is saved yet");
	node("save").onclick();
	assert.deepEqual([...page.messages[0].profiles.map(entry => entry.id)], ["two"]);
});

test("saving without the current machine makes Generic current instead of unavailable", async () => {
	const context = setup();
	const document = makeDocument("G0 X0", { uri: "delete.nc", languageId: "gcode" });
	let manage, handler; const messages = [];
	const { registerCommand } = vscode.commands, { createWebviewPanel, activeTextEditor } = vscode.window, columns = vscode.ViewColumn;
	vscode.commands.registerCommand = (id, run) => { manage = run; return { dispose() {} }; };
	vscode.window.createWebviewPanel = () => ({ webview: { html: "", onDidReceiveMessage: run => { handler = run; }, postMessage: async message => messages.push(message) }, onDidDispose() {}, reveal() {} });
	vscode.ViewColumn = { Beside: 2 };
	try {
		await machine.saveMachineProfiles(document, [profile("one"), profile("two")]);
		await machine.setCurrentMachine(document, "one");
		registerMachineProfileEditor(context);
		manage({ document });
		await handler({ type: "save", profiles: [profile("two")], selectedId: "generic" });
	} finally {
		vscode.commands.registerCommand = registerCommand; vscode.window.createWebviewPanel = createWebviewPanel; vscode.window.activeTextEditor = activeTextEditor; vscode.ViewColumn = columns;
	}
	assert.equal(messages[0].type, "saved", messages[0].notice);
	assert.match(messages[0].notice, /Generic Machine is now current/);
	assert.equal(machine.getCurrentMachineId(document), "generic");
	assert.equal(machine.getMachineModeForDocument(document).profileError, undefined);
});

// Registers the machine page on a fake host. open(document) gives its message handler
// and the messages it was sent.
async function withMachinePages(run) {
	const context = setup();
	const { registerCommand } = vscode.commands || {}, { createWebviewPanel, activeTextEditor, showWarningMessage, onDidChangeActiveTextEditor } = vscode.window;
	const columns = vscode.ViewColumn, documents = vscode.workspace.textDocuments;
	let manage, page, activate;
	const warnings = [];
	vscode.commands = { ...vscode.commands, registerCommand: (id, callback) => { manage = callback; return { dispose() {} }; } };
	Object.assign(vscode.window, { activeTextEditor: undefined, showWarningMessage: text => warnings.push(text),
		onDidChangeActiveTextEditor: listener => { activate = listener; return { dispose() {} }; },
		createWebviewPanel: () => {
			page = { posted: [], revealed: 0 };
			const current = page;
			return { webview: { html: "", onDidReceiveMessage: receive => { current.receive = receive; }, postMessage: async message => current.posted.push(message) }, onDidDispose() {}, reveal() { current.revealed++; } };
		} });
	vscode.ViewColumn = { Beside: 2 };
	try {
		registerMachineProfileEditor(context);
		await run({ warnings, activate: document => activate({ document }), open(options) { page = undefined; manage(options); return page; } });
	} finally {
		vscode.commands.registerCommand = registerCommand;
		Object.assign(vscode.window, { createWebviewPanel, activeTextEditor, showWarningMessage, onDidChangeActiveTextEditor });
		vscode.ViewColumn = columns; vscode.workspace.textDocuments = documents;
	}
}

test("saving a page writes what changed on it and keeps what changed elsewhere", () => withMachinePages(async ({ open }) => {
	const [first, second] = ["first.nc", "second.nc"].map(uri => makeDocument("G0 X0", { uri }));
	vscode.workspace.textDocuments = [first, second];
	await machine.saveMachineProfiles(first, [profile("lathe"), profile("mill"), profile("old")]);
	await machine.setCurrentMachine(first, "lathe");
	const own = () => JSON.parse(JSON.stringify(machine.getMachineProfiles(first).filter(item => !machine.isBuiltInMachineId(item.id))));
	const opened = own();
	const change = (list, id, values) => list.map(item => item.id === id ? { ...item, ...values } : item);
	const a = open({ document: first }), b = open({ document: second });

	await a.receive({ type: "save", selectedId: "lathe", profiles: change(opened, "lathe", { workOffsets: { G54: { z: -220 } } }) });
	assert.equal(a.posted.at(-1).notice, "Machines saved.");
	assert.deepEqual(a.posted.map(message => message.type), ["saved"], "a page isn't told about its own save twice");
	assert.equal(b.posted.at(-1).type, "machines");
	assert.equal(b.posted.at(-1).profiles.find(item => item.id === "lathe").workOffsets.G54.z, -220, "an open page follows");

	// The second page has unsaved edits, so it still works from the list it opened with.
	await machine.saveMachineFromFile(first, { machine: profile("added") });
	await b.receive({ type: "save", selectedId: "lathe", profiles: change(opened, "lathe", { rapidRate: 24000 }).filter(item => item.id !== "old") });
	assert.match(b.posted.at(-1).notice, /^Machines saved\. Also changed somewhere else meanwhile: lathe\./);
	const saved = own();
	assert.deepEqual(saved.map(item => item.id), ["lathe", "mill", "added"], "a machine added elsewhere stays, one deleted here goes");
	assert.deepEqual([saved[0].rapidRate, saved[0].workOffsets.G54.z], [24000, -220]);
	assert.equal(machine.getCurrentMachineId(first), "lathe");

	// Codes go with the built-in set they differ from.
	const codes = code => ({ lathe: { "motion.dwell": { letter: "G", code, requiredWords: [] } } });
	await a.receive({ type: "save", selectedId: "lathe", loaded: saved, profiles: change(saved, "lathe", { gCodeDialectId: "fanucIso", bindings: codes(104) }) });
	await b.receive({ type: "save", selectedId: "lathe", loaded: saved, profiles: change(saved, "lathe", { bindings: codes(204) }) });
	assert.deepEqual([own()[0].gCodeDialectId, own()[0].bindings.lathe["motion.dwell"].code], ["dmgMori", 204]);

	// Choosing another current machine reaches both.
	await machine.setCurrentMachine(first, "mill");
	for (const page of [a, b]) assert.deepEqual([page.posted.at(-1).type, page.posted.at(-1).defaultId], ["machines", "mill"]);
}));

test("an open page takes over a changed list, and keeps unsaved edits beside machines added since", () => {
	setup();
	const list = [machine.GENERIC_MACHINE_PROFILE, profile("lathe"), profile("mill")];
	const page = runPage({ profiles: list, dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "lathe", defaultId: "lathe" });
	const node = id => page.elements.get(id);
	const names = () => node('profileList').children.map(child => child.textContent);
	const rapid = value => { node('rapidRate').value = value; node('rapidRate').handlers.input(); };
	const next = [list[0], profile("lathe", { rapidRate: 20000, customTimes: { M5: 2 }, bindings: { lathe: { "motion.dwell": { letter: "G", code: 104, requiredWords: [] } } } }), profile("added")];
	page.listeners.message({ data: { type: "machines", profiles: next, defaultId: "added", currentId: "added" } });
	assert.deepEqual(names(), ["Generic Machine", "lathe", "added"]);
	assert.equal(node('rapidRate').value, 20000);
	assert.equal(node('customTimes').children.length, 1);
	assert.match(node('controlsBody').innerHTML, /data-operation="motion\.dwell"[^>]*value="G104"/);
	assert.equal(node('use').disabled, false, "lathe is no longer the current machine");

	rapid("30000");
	page.listeners.message({ data: { type: "machines", profiles: [...next.slice(0, 2), profile("late")], defaultId: "added", currentId: "added" } });
	assert.deepEqual(names(), ["Generic Machine", "lathe", "added", "late"]);
	assert.equal(node('rapidRate').value, "30000");
	node('save').onclick();
	const sent = JSON.parse(JSON.stringify(page.messages.at(-1)));
	assert.deepEqual(sent.loaded.map(item => item.id), ["generic", "lathe", "added", "late"]);
	assert.deepEqual([sent.loaded[1].rapidRate, sent.profiles[0].rapidRate], [20000, 30000]);
	page.listeners.message({ data: { type: "saved", notice: "Machines saved.", profiles: next, defaultId: "added", currentId: "added" } });
	assert.deepEqual([names().length, node('rapidRate').value, node('save').disabled], [3, 20000, true], "after a save the page shows what is stored");
	assert.equal(node('notice').textContent, "Machines saved.");
	rapid("31000");
	assert.equal(node('notice').textContent, "", "an edit clears the old notice");
});

test("a number that can't be read is shown on its own tab when saving", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("vf2")], dialects: [{ id: "dmgMori", label: "DMG" }], currentId: "vf2", defaultId: "vf2" });
	const node = id => page.elements.get(id);
	node('control').value = "FANUC"; node('control').handlers.input();
	node('fields').reportValidity = () => false;
	node('fields').parts[':invalid'] = { closest: () => ({ id: "offsetsPane" }), getAttribute: () => "Reference position 2 Z", validationMessage: "Please enter a number." };
	node('save').onclick();
	assert.equal(page.messages.length, 0);
	assert.equal(node('offsetsPane').hidden, false);
	assert.equal(node('notice').textContent, "Reference position 2 Z: Please enter a number.");
});

test("the machine page opens while another page is active, for the program used last", () => withMachinePages(async ({ open, activate, warnings }) => {
	const [first, second, closed] = ["one.nc", "two.nc", "closed.nc"].map(uri => makeDocument("G0 X0", { uri }));
	vscode.workspace.textDocuments = [];
	assert.equal(open({}), undefined);
	assert.match(warnings[0], /Open a G-code document/);
	vscode.workspace.textDocuments = [{ languageId: "json" }, first, second];
	const opened = open({});
	assert.ok(opened, "any open program will do");
	activate(second);
	assert.ok(open({}), "two.nc has a page of its own");
	activate(closed);
	assert.equal(open({}), undefined);
	assert.equal(opened.revealed, 1, "a closed program isn't used");
	assert.equal(warnings.length, 1);
}));

test("Browse fills in the subprogram folder of the machine it was asked for", async () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("one", { subprogramFolder: "macros" }), profile("two")], dialects: [{ id: "dmgMori", label: "DMG MORI" }], currentId: "one", defaultId: "one" });
	const node = id => page.elements.get(id);
	assert.equal(node("subprogramFolder").value, "macros");
	node("browseFolder").onclick();
	assert.deepEqual({ ...page.messages.pop() }, { type: "browseFolder", id: "one", folder: "macros" });
	page.listeners.message({ data: { type: "folder", id: "one", folder: "C:/probing" } });
	assert.equal(node("subprogramFolder").value, "C:/probing");
	page.listeners.message({ data: { type: "folder", id: "generic", folder: "C:/other" } });
	node("save").onclick();
	assert.deepEqual([...page.messages.pop().profiles.map(entry => entry.subprogramFolder)], ["C:/probing", ""]);
	const generic = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE], dialects: [], currentId: "generic", defaultId: "generic" });
	assert.equal(generic.elements.get("browseFolder").disabled, true);
});

test("the folder dialog starts at the folder in use, and cancelling changes nothing", async () => {
	const context = setup();
	const document = { ...makeDocument("G0 X0", { fsPath: "C:/jobs/browse.nc" }), languageId: "gcode" };
	let manage, handler, picked; const messages = [], asked = [];
	const { registerCommand } = vscode.commands, { createWebviewPanel, showOpenDialog } = vscode.window, columns = vscode.ViewColumn;
	vscode.commands.registerCommand = (id, run) => { manage = run; return { dispose() {} }; };
	vscode.window.createWebviewPanel = () => ({ webview: { html: "", onDidReceiveMessage: run => { handler = run; }, postMessage: async message => messages.push(message) }, onDidDispose() {}, reveal() {} });
	vscode.window.showOpenDialog = async options => { asked.push(options); return picked; };
	vscode.ViewColumn = { Beside: 2 };
	try {
		registerMachineProfileEditor(context);
		manage({ document });
		await handler({ type: "browseFolder", id: "one", folder: "" });
		assert.deepEqual(messages, []);
		picked = [vscode.Uri.file("C:/probing")];
		await handler({ type: "browseFolder", id: "one", folder: path.resolve("macros") });
	} finally {
		Object.assign(vscode.commands, { registerCommand }); Object.assign(vscode.window, { createWebviewPanel, showOpenDialog }); vscode.ViewColumn = columns;
	}
	assert.deepEqual(messages, [{ type: "folder", id: "one", folder: picked[0].fsPath }]);
	assert.deepEqual(asked.map(options => [options.canSelectFolders, options.canSelectFiles, options.defaultUri.fsPath]), [[true, false, path.dirname(document.uri.fsPath)], [true, false, vscode.Uri.file(path.resolve("macros")).fsPath]]);
});

test("codes that aren't moves are rows of code, name and group, added with + and saved with the machine", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("source", { nonMotionCodes: "M25, M80",
		nonMotionCodeLabels: { M80: { name: "Open door", group: "Door" } } })], dialects: [], currentId: "source", defaultId: "generic" });
	const node = id => page.elements.get(id);
	const rows = () => node('commandRows').children.map(row => row.children.slice(0, 3).map(field => field.value));
	assert.deepEqual(rows(), [["M25", "", ""], ["M80", "Open door", "Door"]]);
	assert.equal(node('commandHeader').hidden, false);
	const type = (row, column, value) => { const field = node('commandRows').children[row].children[column]; field.value = value; field.handlers.input(); };
	node('addCommand').onclick();
	type(2, 0, "M81"); type(2, 1, "Close door"); type(2, 2, "Door");
	node('commandRows').children[0].children[4].onclick();
	assert.deepEqual(rows(), [["M80", "Open door", "Door"], ["M81", "Close door", "Door"]]);
	node('save').onclick();
	const saved = JSON.parse(JSON.stringify(page.messages[0].profiles.find(item => item.id === "source")));
	assert.equal(saved.nonMotionCodes, "M80, M81");
	assert.deepEqual(saved.nonMotionCodeLabels, { M80: { name: "Open door", group: "Door" }, M81: { name: "Close door", group: "Door" } });
	assert.deepEqual(machine.normalizeMachineProfiles([saved])[0].nonMotionCodeLabels, { M80: { name: "Open door", group: "Door" }, M81: { name: "Close door", group: "Door" } });
	// A name with no code is refused before anything is sent.
	page.listeners.message({ data: { type: "saved", notice: "", defaultId: "generic", currentId: "source" } });
	node('addCommand').onclick(); type(2, 1, "Parts catcher");
	node('save').onclick();
	assert.equal(page.messages.length, 1);
	assert.match(node('notice').textContent, /needs its code/);
	// Built-in machines can't be edited.
	node('profileList').children[0].onclick();
	assert.equal(node('addCommand').disabled, true);
	assert.deepEqual(rows(), []);
	assert.equal(node('commandHeader').hidden, true);
});

test("a timed code shows its name on Timing, and a listed code its time on the Machine tab", () => {
	setup();
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("source", { nonMotionCodes: "M80, M81",
		nonMotionCodeLabels: { M80: { name: "Open door", group: "Door" }, M81: { name: "Close door", group: "Door" } }, customTimes: { M80: 4, M5: 1.5 } })],
		dialects: [], currentId: "source", defaultId: "generic" });
	const node = id => page.elements.get(id);
	const names = () => node('customTimes').children.map(row => row.children[2].textContent);
	const notes = () => node('commandRows').children.map(row => row.children[3].hidden ? "" : row.children[3].textContent);
	assert.deepEqual(names(), ["Open door", ""]);
	assert.deepEqual(notes(), ["4 s on Timing", ""]);
	// Typing on either side updates the other.
	const timing = node('customTimes').children[1].children;
	timing[0].value = "M081"; timing[0].handlers.input();
	timing[1].value = "2.5"; timing[1].handlers.input();
	assert.deepEqual(names(), ["Open door", "Close door"]);
	assert.deepEqual(notes(), ["4 s on Timing", "2.5 s on Timing"]);
	const name = node('commandRows').children[0].children[1];
	name.value = "Door open"; name.handlers.input();
	assert.deepEqual(names(), ["Door open", "Close door"]);
	node('timingPane').hidden = true;
	node('commandRows').children[0].children[3].onclick();
	assert.equal(node('timingPane').hidden, false, "the note opens the Timing tab");
	node('save').onclick();
	const saved = JSON.parse(JSON.stringify(page.messages[0].profiles.find(item => item.id === "source")));
	assert.deepEqual(saved.customTimes, { M80: 4, M81: 2.5 }, "times are still saved from Timing only");
});

test("the machine page sets a mill's rotary axes, G51 steps and G0 path", () => {
	setup();
	const dialects = [{ id: "dmgMori", label: "DMG MORI" }];
	const page = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, profile("source", { machineMode: "mill" })], dialects, currentId: "source", defaultId: "generic" });
	const node = id => page.elements.get(id);
	const type = (id, value) => { node(id).value = value; node(id).handlers.input(); };
	assert.equal(node("rotaryAxesFields").hidden, false);
	assert.deepEqual([node("scalingSteps").value, node("rapidPath").value, node("rotary-0-letter").value, node("rotary-0-axis").disabled], ["unset", "straight", "", true], "nothing is assumed");
	type("scalingSteps", "thousandth");
	type("rapidPath", "independent");
	type("rotary-0-letter", "C");
	assert.deepEqual([node("rotary-0-axis").value, node("rotary-0-carries").value, node("rotary-0-axis").disabled], ["Z", "table", false], "a new axis starts as the usual one");
	type("rotary-1-letter", "B");
	type("rotary-1-carries", "head");
	type("rotary-1-positive", "rightHanded");
	type("rotary-1-pivotZ", "150.5");
	type("rotary-1-min", "-110");
	type("rotary-1-max", "110");
	type("rotary-1-rapidRate", "3600");
	node("save").onclick();
	const saved = machine.normalizeMachineProfiles(page.messages[0].profiles.filter(item => item.id === "source"))[0];
	assert.deepEqual([saved.scalingSteps, saved.rapidPath], ["thousandth", "independent"]);
	assert.deepEqual(JSON.parse(JSON.stringify(saved.rotaryAxes)), [
		{ letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "leftHanded" },
		{ letter: "B", carries: "head", axis: [0, 1, 0], pivot: [0, 0, 150.5], positive: "rightHanded", min: -110, max: 110, rapidRate: 3600 }
	]);
	const other = runPage({ profiles: [machine.GENERIC_MACHINE_PROFILE, saved], dialects, currentId: "source", defaultId: "generic" });
	for (const id of ["rotary-1-letter", "rotary-0-letter"]) { other.elements.get(id).value = ""; other.elements.get(id).handlers.input(); }
	other.elements.get("save").onclick();
	assert.equal(other.messages[0].profiles.find(item => item.id === "source").rotaryAxes.length, 0, "and takes them away");
	assert.equal(runPage({ profiles: [profile("turning", { machineMode: "latheDiameter" })], dialects, currentId: "turning", defaultId: "turning" }).elements.get("rotaryAxesFields").hidden, true);
});
