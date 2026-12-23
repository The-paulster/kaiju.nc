// Vision's Offsets panel, its playback list and dot, and what its numbers look like.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const trace = require("../src/MetaExecutionTrace");
const machine = require("../src/MetaMachineMode");
const { formatHumanNumber } = require("../src/MetaHumanFormat");
const { runVision } = require("./example-webview-harness");

const PROGRAM = "G21 G90 G17\nG54 G0 X0 Y0\nG1 X10. F100.\nG55 G1 Y20.\nM30";
let panel;
vscode.window.createWebviewPanel = () => panel = {
	webview: { html: "", onDidReceiveMessage(handler) { panel.receive = handler; }, postMessage: async () => true },
	onDidDispose() {},
	reveal() {}
};
const label = () => /id="offsetSource">([^<]*)/.exec(panel.webview.html)[1];
const data = () => JSON.parse(/id="vision-data"[^>]*>([\s\S]*?)<\/script>/.exec(panel.webview.html)[1]);

async function open(source, name) {
	const document = host.makeTextDocument(source, name);
	await host.showEditor(document, 0);
	await vscode.commands.executeCommand("kaijuNC.vision");
	await host.waitFor(() => trace.getExecutionTrace(document)?.status !== "running", "the trace ends");
	return document;
}

// The page of the report as it is now: what it posts, and its timers, run by hand.
function openPage(saved) {
	const page = runVision(panel.webview.html, { dualView: true, sharedAxis: "x", ...saved });
	page.run = code => vm.runInContext(code, page.context);
	page.read = code => JSON.parse(page.run(`JSON.stringify(${code})`));
	page.posted = [];
	page.timers = [];
	page.context.vscodePost = message => page.posted.push(JSON.parse(JSON.stringify(message)));
	page.context.addTimer = callback => page.timers.push(callback);
	page.context.dropTimers = () => { page.timers.length = 0; };
	page.run("vscode.postMessage = vscodePost; window.setTimeout = callback => addTimer(callback); window.clearTimeout = () => dropTimers();");
	page.sent = () => page.posted.splice(0).map(message => message.type);
	return page;
}

test.before(() => host.activate());
test.after(() => { for (const item of host.context.subscriptions) item?.dispose?.(); });

test("offsets not applied stay a preview through every other change, until Apply or Reset", async () => {
	const document = await open(PROGRAM, "draft.nc");
	const offsets = { G54: { x: 0, y: 0, z: 0, c: 0 }, G55: { x: 200.5, y: 0, z: 0, c: 0 } };
	// What the page sends, with the offsets its fields would have.
	const options = changes => ({ ...openPage().read("collectVisionOptions()"), workOffsets: data().options.workOffsets, ...changes });
	const isPreview = step => assert.deepEqual([label(), data().options.workOffsets.G55.x], ["Preview — not applied", 200.5], step);
	await panel.receive({ type: "previewOffsets", offsets, referenceFrame: "G53", options: options() });
	isPreview("typed");
	await panel.receive({ type: "saveVisionSettings", options: options({ showLabels: false }) });
	await panel.receive({ type: "setVisionAnalysis", options: options({ analysisMode: "asWritten" }) });
	isPreview("Motion data");
	await panel.receive({ type: "setVisionLive", options: options({ live: true }) });
	isPreview("Live");
	await panel.receive({ type: "saveMacroInputs", macroInputs: {}, options: options() });
	isPreview("Macro");
	await vscode.commands.executeCommand("kaijuNC.setMachineModeMill");
	await host.fire("changeConfiguration", { affectsConfiguration: key => key === "kaijuNC.chronoblade.machineMode" });
	isPreview("the machine");
	await panel.receive({ type: "saveOffsets", offsets, referenceFrame: "G53", options: options() });
	assert.equal(label(), "Using program overrides");
	assert.equal(machine.getDocumentWorkOffsets(document).G55.x, 200.5);
	assert.equal(options().offsetsDirty, false);
	await panel.receive({ type: "resetOffsets", options: options({ offsetsDirty: true }) });
	assert.equal(label(), "Using machine defaults");
});

test("a preview waits for the mouse button and the typing, and Apply, Reset and playback need none", async () => {
	await open(PROGRAM, "wait.nc");
	const page = openPage();
	page.run("previewOffsets()");
	assert.deepEqual(page.sent(), ["offsetDraft"]);
	page.timers.shift()();
	assert.deepEqual(page.sent(), ["previewOffsets"]);
	// A click on another control: the field changes while the button is down.
	page.run("setMouseDown(true); previewOffsets()");
	assert.equal(page.timers.length, 0);
	page.run("setMouseDown(false)");
	assert.equal(page.timers.length, 1);
	page.sent();
	page.timers.shift()();
	assert.deepEqual(page.sent(), ["previewOffsets"]);
	for (const [button, message] of [["saveOffsets", "saveOffsets"], ["resetOffsets", "resetOffsets"], ["playbackToggle", "startVisionPlayback"]]) {
		page.run("setMouseDown(true); previewOffsets(); setMouseDown(false)");
		page.sent();
		page.get(button).listeners.click({});
		assert.deepEqual([page.sent(), page.timers.length], [[message], 0], button);
	}
});

test("the field in use and an unfinished number are kept for the page that comes next", async () => {
	await open(PROGRAM, "focus.nc");
	const page = openPage();
	const type = (place, field, inserted) => page.read(`(offsetPlace = ${JSON.stringify(place)}, getTypedText(${JSON.stringify(field)}, ${JSON.stringify(inserted)}))`);
	const unfinished = { value: "", validity: { badInput: true } };
	assert.equal(type({ index: 1, before: "" }, { value: "12.5" }, "5"), "12.5");
	assert.equal(type({ index: 1, before: "100" }, unfinished, "-"), "-");
	assert.equal(type({ index: 1, before: "", typed: "5" }, unfinished, "."), "5.");
	assert.equal(type({ index: 1, before: "100" }, unfinished, "."), "100.");
	assert.equal(type({ index: 1, before: "", typed: "5.2" }, unfinished, null), "5.");
	assert.equal(type({ index: 1, before: "", typed: "5" }, { value: "", validity: { badInput: false } }, null), "");

	const events = page.read(`(() => {
		const events = [];
		const control = name => ({ focus: () => events.push("focus " + name), select: () => events.push("select " + name), closest: () => null });
		offsetControls.splice(0, offsetControls.length, control("X"), control("Y"));
		document.execCommand = (command, shown, text) => events.push(command + " " + text);
		offsetPanel.classList.add("open");
		for (const place of [undefined, { index: 1 }, { index: 1, typed: "-3" }, { index: 0, typed: "" }]) {
			offsetPlace = place;
			restoreOffsetPlace();
			events.push("|");
		}
		return events;
	})()`);
	assert.equal(events.join(", "), "|, focus Y, select Y, |, focus Y, select Y, insertText -3, |, focus X, select X, delete , |");
	page.run("keepOffsetPlace({ index: 4, typed: '-3' }); framesUnfolded = true; saveViewport()");
	const state = page.read("vscode.getState()");
	assert.deepEqual([state.offsetPlace, state.framesUnfolded], [{ index: 4, typed: "-3" }, true]);
	assert.deepEqual(openPage(state).read("[offsetPlace, framesUnfolded]"), [{ index: 4, typed: "-3" }, true]);
});

test("offsets shown from another frame have no noise in their last digits", async () => {
	await open(PROGRAM, "noise.nc");
	const { G54, G55 } = { G54: { x: -401.237, y: -212.884, z: -300.1 }, G55: { x: -512.884, y: -212.391, z: -300.4 } };
	await panel.receive({ type: "previewOffsets", offsets: { G54, G55 }, referenceFrame: "G54", options: {} });
	const row = /<tr data-offset-code="G55">[\s\S]*?<\/tr>/.exec(panel.webview.html)[0];
	const shown = axis => new RegExp(`data-offset-axis="${axis}"[^>]*value="([^"]*)"`).exec(row)[1];
	assert.deepEqual(["x", "y", "z"].map(shown), ["-111.647", "0.493", "-0.3"]);
	const page = openPage();
	// The same with the page's own fields, and back to G53's numbers.
	const result = page.read(`(() => {
		const rows = Object.entries(${JSON.stringify({ G53: {}, G54, G55 })}).map(([code, values]) => {
			const fields = Object.fromEntries(["x", "y", "z", "c"].map(axis => ["[data-offset-axis='" + axis + "']", { value: String(values[axis] || 0) }]));
			return { getAttribute: () => code, querySelector: selector => fields[selector] || { checked: false, value: "" }, fields };
		});
		document.querySelectorAll = selector => selector === "[data-offset-code]" ? rows : [];
		Object.assign(offsetReferenceOrigin, { x: 0, y: 0, z: 0, c: 0 });
		selectOffsetReference({ closest: () => rows[1] });
		return { fields: Object.values(rows[2].fields).map(field => field.value), offsets: collectWorkOffsets().G55 };
	})()`);
	assert.deepEqual(result.fields, ["-111.647", "0.493", "-0.3", "0"]);
	assert.deepEqual([result.offsets.x, result.offsets.y, result.offsets.z], [G55.x, G55.y, G55.z]);
});

test("labels and hovers have the decimal places of every other KAIJU readout", async () => {
	await open(PROGRAM, "places.nc");
	const page = openPage();
	for (const [minimumDecimalPlaces, maximumDecimalPlaces] of [[3, 3], [4, 3], [0, 0], [0, 3], [2, 5]]) for (const value of [1.2345, 0.0625, 2, -10.5]) {
		const places = { minimumDecimalPlaces, maximumDecimalPlaces };
		assert.equal(page.read(`formatAxisNumber(${value}, ${JSON.stringify(places)})`), formatHumanNumber(value, places), JSON.stringify([value, places]));
	}
	assert.deepEqual(["2", "1.5", "0.0625"].map(value => page.read(`formatAxisNumber(${value}, { minimumDecimalPlaces: 4, maximumDecimalPlaces: 3 }, true)`)), ["2.", "1.5", "0.0625"]);
});

test("the playback dot's color comes from the words of the line, not its comments", async () => {
	const RAPID = "#ff8800", CUT = "#ffd500", FLOW = "#2F6DA5", SPINDLE = "#ff2b2b", M_CODE = "#9CDCFE", TOOL = "#88ff00", MACRO = "#eb17e4";
	const lines = [
		["G21 G90 G17 G54 G94", FLOW], ["#139=100", MACRO], ["T1 M6", TOOL], ["T#139 M6", TOOL], ["G0 X0 Y0 (MOVE TO T2 POSITION)", RAPID], ["(M8 IS ON LATER)", FLOW],
		["G97S1200M3", SPINDLE], ["G96 S[#139] M04", SPINDLE], ["G96 S#139 M04", SPINDLE], ["G40 (G41 IS NOT USED)", "#8e44ad"], ["G43 H1", "#1f7a3a"],
		["M8", M_CODE], ["IF[COS[#139] GT 5] GOTO 20", FLOW], ["G1 X5. F100.", CUT], ["N20 M30", M_CODE]
	];
	await open(lines.map(([line]) => line).join("\n"), "dot.nc");
	await panel.receive({ type: "startVisionPlayback" });
	const page = openPage();
	const colors = page.read(`playback.entries.map((entry, index) => {
		playback.cursor = index;
		return [entry.sourceLine, getPlaybackDotColor(entry, getPlaybackProjectionIndex(getProjectedPlaneData("xy", planes.xy)).motions.get(index))];
	})`);
	assert.deepEqual(colors, lines);
});

test("the dot has the cutting color while a cycle feeds", async () => {
	await open("G21 G90 G17 G54 G94\nG0 X0 Y0 Z50.\nG98 G81 X20. Y0 Z-20. R2. F120.\nG80\nM30", "drill.nc");
	await panel.receive({ type: "startVisionPlayback" });
	const page = openPage();
	const moves = page.read(`getPlaybackSteps().filter(step => step.entry === 2 && step.row).map(step => {
		playback.active = true;
		playback.cursor = 2;
		playback.progress = { step, fraction: 0.5 };
		return [step.row.motionCode, getCurrentPlaybackDot(getProjectedPlaneData("xy", planes.xy)).color];
	})`);
	assert.ok(moves.some(([code]) => code === 1) && moves.some(([code]) => code === 0));
	for (const [code, color] of moves) assert.equal(color, code === 0 ? "#ff8800" : "#ffd500");
});

test("playback always lists five lines, marks only Trace's own as T, and follows Node line at once", async () => {
	await open("#101=2\nN1 G1 X#101 F100.\n#101=#101-1\nIF[#101 GT 0] GOTO 1\nG0 Y1.\nM30", "list.nc");
	await panel.receive({ type: "startVisionPlayback" });
	const page = openPage();
	page.get("lineData").value = "trace";
	const list = cursor => {
		page.run(`playback.active = true; setPlaybackCursor(${cursor}); updatePlaybackPanel()`);
		return [...page.get("playbackContext").innerHTML.matchAll(/<span>([TS]\d+)<\/span>/g)].map(match => match[1]);
	};
	const count = page.read("playback.entries.length");
	for (let cursor = 0; cursor < count; cursor++) assert.equal(list(cursor).length, 5, `event ${cursor + 1}`);
	const traced = list(3), outputLines = page.read("playback.entries.slice(1, 6).map(entry => entry.decompositionLineNumber ?? null)");
	assert.ok(outputLines.includes(null) && outputLines.some(Number.isFinite));
	assert.deepEqual(traced, ["S2", "S3", "S4", "S2", "S3"].map((line, index) => outputLines[index] === null ? line : "T" + outputLines[index]));
	page.get("lineData").value = "source";
	page.get("lineData").listeners.change();
	assert.deepEqual([...page.get("playbackContext").innerHTML.matchAll(/<span>([TS]\d+)<\/span>/g)].map(match => match[1]), ["S2", "S3", "S4", "S2", "S3"]);
});

test("the legend moves beside the 3D controls only where it would cover them", async () => {
	await open(PROGRAM, "legend.nc");
	const page = openPage();
	const right = (height, hidden) => page.read(`(() => {
		Object.assign(isoControl, { hidden: ${hidden}, offsetHeight: 280, offsetWidth: 150 });
		markerLegend.offsetHeight = 300;
		viewerSlot.clientHeight = ${height};
		placeMarkerLegend();
		return markerLegend.style.right;
	})()`);
	assert.deepEqual([right(500, false), right(700, false), right(500, true)], ["170px", "", ""]);
});
