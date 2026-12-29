const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { vscode, configurationValues } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const { registerKaijuSettings, getPageData, validateUpdate, renderSettingsHtml, settingsClient } = require("../src/kaijuSettings");
const { GROUPS, GUIDE } = require("../src/kaijuSettings/guide");
const { settingsPictures } = require("../src/kaijuSettings/pictures");
const packageJson = require("../package.json");

const allKeys = packageJson.contributes.configuration.flatMap(section => Object.keys(section.properties || {}));

test("the page lists every KAIJU setting exactly once, each explained and grouped", () => {
	configurationValues.clear();
	const { settings, groups } = getPageData();
	assert.deepEqual(settings.map(setting => setting.key).sort(), [...allKeys].sort());
	const groupIds = new Set(groups.map(group => group.id));
	for (const setting of settings) {
		assert.ok(groupIds.has(setting.group), `${setting.key} is in a known group`);
		assert.ok(setting.title && setting.summary, `${setting.key} has a title and an explanation`);
	}
	for (const key of Object.keys(GUIDE)) assert.ok(allKeys.includes(key), `guide entry ${key} matches a real setting`);
	for (const feature of ["sense", "vision", "chronoblade"]) assert.match(settings.find(setting => setting.key === `kaijuNC.${feature}.xAxisMode`).summary, /^Legacy/, "the machine's type decides how X is read");
	assert.ok(settings.filter(setting => setting.core).length >= 12, "core settings are marked");
	assert.deepEqual(GROUPS.map(group => group.id).filter(id => !settings.some(setting => setting.group === id)), [], "no empty groups");
});

test("examples come from the real formatter and number formatter, and follow the settings", () => {
	configurationValues.clear();
	const first = getPageData().examples;
	assert.match(first.format.after, /G00 X10\.000 Z2\.000/);
	assert.match(first.format.after, /G81 X5\.000 Y5\.000 Z-10\.000 R2\.000 F100\.000 K3$/m, "repeat counts stay whole");
	assert.match(first.format.after, /G43 H1 Z50\.000/, "tool-length H stays whole");
	configurationValues.set("kaijuNC.format.decimalPlaces", 1);
	configurationValues.set("kaijuNC.display.maximumDecimalPlaces", 5);
	configurationValues.set("kaijuNC.display.minimumDecimalPlaces", 1);
	const second = getPageData().examples;
	assert.match(second.format.after, /G00 X10\.0 Z2\.0/);
	assert.equal(second.display.after, "12.5   0.1   3.14159   100.0");
	configurationValues.clear();
});

test("updates are checked before anything is written", () => {
	assert.equal(validateUpdate("kaijuNC.alerts.rapidFeed.enabled", false), false);
	assert.equal(validateUpdate("kaijuNC.trace.maxExecutionSteps", 2000000), 2000000);
	assert.equal(validateUpdate("kaijuNC.vision.renderer", "canvas"), "canvas");
	const refusals = [
		["kaijuNC.notASetting", true, /isn't a KAIJU setting/],
		["kaijuNC.alerts.rapidFeed.enabled", "yes", /on or off/],
		["kaijuNC.trace.maxExecutionSteps", 1.5, /whole number/],
		["kaijuNC.trace.maxExecutionSteps", 0, /smallest allowed value is 1/],
		["kaijuNC.trace.maxExecutionSteps", 99999999, /largest allowed value/],
		["kaijuNC.vision.renderer", "opengl", /listed options/],
		["kaijuNC.machineProfiles.customProfiles", [], /settings\.json/],
		["kaijuNC.format.decimalPlaces", "", /Enter a number/]
	];
	for (const [key, value, reason] of refusals) assert.throws(() => validateUpdate(key, value), reason, `${key}=${JSON.stringify(value)}`);
});

test("pictures draw for their settings and follow the values", () => {
	const pictures = settingsPictures();
	const values = { "kaijuNC.vision.lineThickness": 3, "kaijuNC.vision.xzOrientation": "zRightXUp" };
	assert.match(pictures.pathStyle(values), /stroke-width="6"/);
	assert.match(pictures.orientation(values, "kaijuNC.vision.xzOrientation"), /aria-label="Z points right, X points up"/);
	assert.match(pictures.statusBar({ "kaijuNC.sense.statusBarVerbose": false }), />G00</);
	assert.match(pictures.statusBar({}), /G00 \(Rapid\)/);
	assert.match(pictures.arcTolerance({ "kaijuNC.alerts.illegalArcs.tolerance": 0.002 }), /up to 0\.002/);
	assert.match(settingsPictures({ "kaijuNC.alerts.illegalArcs.tolerance": 0.05 }).arcTolerance({ "kaijuNC.alerts.illegalArcs.tolerance": "" }), /up to 0\.05/, "a blank value shows the setting default");
	for (const name of Object.keys(pictures)) assert.ok(Object.values(GUIDE).some(entry => entry.picture === name), `${name} is used`);
});

// Runs the page script against a small DOM double.
function runPage(focusKey) {
	configurationValues.clear();
	const html = renderSettingsHtml(getPageData(), focusKey);
	assert.match(html, /Content-Security-Policy[^>]*script-src 'nonce-/);
	const dataStart = html.indexOf('id="pageData">') + 'id="pageData">'.length;
	const pageData = html.slice(dataStart, html.indexOf("</script>", dataStart));
	const scriptStart = html.lastIndexOf("<script nonce=");
	const script = html.slice(html.indexOf(">", scriptStart) + 1, html.lastIndexOf("</script>"));
	const elements = new Map();
	const element = id => ({ id, innerHTML: "", textContent: "", listeners: {}, classList: { add() {}, remove() {}, toggle() {} },
		addEventListener(type, listener) { this.listeners[type] = listener; }, getAttribute() { return null; }, scrollIntoView() {} });
	const documentDouble = {
		getElementById(id) {
			if (id === "pageData") return { textContent: pageData };
			if (!elements.has(id)) elements.set(id, element(id));
			return elements.get(id);
		},
		querySelectorAll: () => [],
		addEventListener(type, listener) { documentDouble.listeners[type] = listener; },
		listeners: {},
		body: { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }
	};
	const messages = [];
	const windowDouble = { scrollY: 0, scrollTo() {}, addEventListener(type, listener) { windowDouble.listeners[type] = listener; }, listeners: {} };
	vm.runInNewContext(script, { document: documentDouble, window: windowDouble, setTimeout, acquireVsCodeApi: () => ({ postMessage: message => messages.push(message) }) });
	return { main: elements.get("main"), nav: elements.get("nav"), search: elements.get("search"), documentDouble, windowDouble, messages };
}

test("the page renders groups, explanations, pictures and live examples, and sends checked updates", () => {
	const page = runPage();
	const html = page.main.innerHTML;
	for (const group of ["Machine", "Alerts", "Reconstructor (Format Document)", "Trace", "Vision"]) assert.match(html, new RegExp(`<h2>${group.replace(/[()]/g, "\\$&")}</h2>`));
	assert.match(html, /Colour tooltips/);
	assert.match(html, /Impossible arcs<span class="badge core">Core<\/span>/);
	assert.match(html, /Live example: Format Document with your settings/);
	assert.match(html, /<div class="picture" data-picture="pathStyle"/);
	assert.match(html, /<label class="switch"><input type="checkbox" id="control-kaijuNC-alerts-rapidFeed-enabled"[^>]* checked/);
	assert.match(html, /data-json="kaijuNC\.machineProfiles\.customProfiles">Edit in settings\.json/);
	assert.match(page.nav.innerHTML, /href="#group-vision"/);
	assert.equal(page.documentDouble.body.attributes["data-ready"], "true", "the page marks itself ready once handlers are attached");
	page.search.listeners.input({ target: { value: "rapid" } });
	assert.match(page.main.innerHTML, /Feed on a rapid/);
	assert.doesNotMatch(page.main.innerHTML, /Colour tooltips/);
	page.search.listeners.input({ target: { value: "nothing-matches-this" } });
	assert.match(page.main.innerHTML, /No settings match/);
	const checkbox = { checked: false, type: "checkbox", getAttribute: name => name === "data-key" ? "kaijuNC.alerts.rapidFeed.enabled" : null };
	page.main.listeners.change({ target: checkbox });
	assert.deepEqual(JSON.parse(JSON.stringify(page.messages.at(-1))), { type: "update", key: "kaijuNC.alerts.rapidFeed.enabled", value: false });
	page.search.listeners.input({ target: { value: "" } });
	page.windowDouble.listeners.message({ data: { type: "error", key: "kaijuNC.alerts.rapidFeed.enabled", message: "Choose on or off." } });
	assert.match(page.main.innerHTML, /<span class="error" role="alert">Choose on or off\.<\/span>/);
	page.documentDouble.listeners.click({ target: { closest: () => ({ getAttribute: name => name === "data-reset" ? "kaijuNC.alerts.rapidFeed.enabled" : null }) } });
	page.search.listeners.input({ target: { value: "" } });
	assert.doesNotMatch(page.main.innerHTML, /class="error"/, "resetting a setting clears its error");
});

// Just enough of a DOM tree to redraw one.
class TreeNode {
	constructor(tagName, properties = {}, ...children) {
		Object.assign(this, { tagName, id: "", className: "", childNodes: [], removed: false }, properties);
		for (const child of children) this.insert(child, this.childNodes.length);
	}
	get children() { return this.childNodes; }
	insert(child, at) { if (child.parent) child.remove(); child.removed = false; child.parent = this; this.childNodes.splice(at, 0, child); }
	remove() { this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1); this.parent = undefined; this.removed = true; }
	contains(node) { return node === this || Boolean(node.parent) && this.contains(node.parent); }
	before(...nodes) { for (const node of nodes) this.parent.insert(node, this.parent.childNodes.indexOf(this)); }
	after(...nodes) { for (const node of nodes.reverse()) this.parent.insert(node, this.parent.childNodes.indexOf(this) + 1); }
	closest() { return this.className.startsWith("setting") ? this : this.parent && this.parent.closest(); }
}

test("a redraw leaves the field being edited in place and refreshes everything around it", () => {
	const tree = (arrowSize, lineThickness, changed) => {
		const card = (id, value, className) => new TreeNode("ARTICLE", { id, className }, new TreeNode("DIV"),
			new TreeNode("DIV", { className: "control" }, new TreeNode("INPUT", { id: `control-${id}`, type: "number", value, defaultValue: value })), new TreeNode("DIV", { className: "meta", text: className }));
		return new TreeNode("MAIN", {}, new TreeNode("SECTION", { id: "group-machine" }), new TreeNode("SECTION", { id: "group-vision" }, card("line", lineThickness, changed), card("arrow", arrowSize, "setting")));
	};
	const page = runPage();
	const shown = tree("2.5", "1", "setting"), next = [tree("2.5", "2", "setting changed"), tree("4", "2", "setting changed"), tree("5", "2", "setting changed")];
	page.main.childNodes = page.main.children = shown.childNodes;
	page.main.contains = node => shown.contains(node);
	page.documentDouble.createElement = () => next.shift();
	const [line, arrow] = shown.childNodes[1].childNodes;
	const field = arrow.childNodes[1].childNodes[0];
	page.documentDouble.activeElement = field;
	const saved = () => page.windowDouble.listeners.message({ data: { type: "data", data: getPageData() } });
	// Line thickness was saved while Arrow size holds a number that isn't finished.
	field.value = "3";
	saved();
	assert.deepEqual([field.removed, shown.contains(field), field.value], [false, true, "3"]);
	assert.equal(line.removed, true);
	assert.deepEqual(shown.childNodes[1].childNodes.map(card => [card.className, card.childNodes[1].childNodes[0].value]), [["setting changed", "2"], ["setting", "3"]]);
	// Saved as something else, then changed elsewhere with nothing typed: the field follows.
	field.defaultValue = "3";
	saved();
	assert.deepEqual([field.value, field.defaultValue], ["4", "4"]);
	saved();
	assert.equal(field.value, "5");
	assert.deepEqual(page.messages, [], "a redraw saves nothing");
});

test("the current machine and Generic Machine's bindings are chosen by name from what exists", () => {
	configurationValues.clear();
	const byKey = key => getPageData().settings.find(setting => setting.key === key);
	const machines = byKey("kaijuNC.machineProfiles.defaultProfile");
	assert.deepEqual(machines.choices.find(choice => choice.value === "generic"), { value: "generic", label: "Generic Machine" });
	const bindings = byKey("kaijuNC.gCodeDialect.defaultProfile");
	assert.ok(bindings.choices.some(choice => choice.value === "fanucIso" && /FANUC/.test(choice.label)));
	assert.ok(bindings.choices.some(choice => choice.value === "dmgMori"));
	assert.throws(() => validateUpdate("kaijuNC.machineProfiles.defaultProfile", "no-such-machine"), /listed options/);
	assert.equal(validateUpdate("kaijuNC.machineProfiles.defaultProfile", "generic"), "generic");
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "deleted-machine");
	assert.deepEqual(byKey("kaijuNC.machineProfiles.defaultProfile").choices.at(-1), { value: "deleted-machine", label: "deleted-machine (not found)" }, "a missing machine stays visible");
	configurationValues.clear();
	const page = runPage();
	assert.match(page.main.innerHTML, /<select id="control-kaijuNC-machineProfiles-defaultProfile"[^>]*><option value="generic" selected>Generic Machine<\/option>/);
	assert.match(page.main.innerHTML, /<details class="details"><summary>VS Code description<\/summary><p>/, "the formal description is folded away");
	assert.match(page.main.innerHTML, /<h3>Your machines<span class="key">machineProfiles\.customProfiles<\/span><\/h3>/);
});

test("a machine that can't be read is left out of the choices, and the page still works", () => {
	configurationValues.clear();
	const { GENERIC_MACHINE_PROFILE } = require("../src/MetaMachineMode");
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...GENERIC_MACHINE_PROFILE, id: "newer", label: "Newer", emptyMacros: "ask" }, { ...GENERIC_MACHINE_PROFILE, id: "good", label: "Good" }]);
	const { choices } = getPageData().settings.find(setting => setting.key === "kaijuNC.machineProfiles.defaultProfile");
	assert.deepEqual(choices.map(choice => choice.value), ["generic", "genericMill", "genericLathe", "good"]);
	assert.equal(validateUpdate("kaijuNC.vision.plane", "auto"), "auto");
	configurationValues.clear();
});

test("code reads setting defaults from package.json instead of repeating them", () => {
	const fs = require("node:fs"), path = require("node:path");
	const root = path.join(__dirname, "../src");
	const repeats = fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith(".js")).flatMap(name => {
		const text = fs.readFileSync(path.join(root, name), "utf8");
		const configs = [...text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*vscode\.workspace\.getConfiguration\("([^"]+)"/g)];
		return [...text.matchAll(/(\w+)\.get\("([^"]+)",\s*(true|false|-?[\d.]+|"[^"]*"|\[\]|\{\})\)/g)].flatMap(call => {
			const config = configs.filter(entry => entry[1] === call[1] && entry.index < call.index).pop();
			return config ? [`${name}: ${config[2]}.${call[2]}`] : [];
		});
	});
	const { getSettingDefault } = require("../src/MetaSettingDefaults");
	assert.deepEqual(repeats.filter(entry => { try { getSettingDefault(entry.split(": ")[1]); return true; } catch { return false; } }), []);
});

test("the G0, G1 and F syntax colours are the shared toolpath colours", () => {
	const { RAPID_COLOR, CUT_COLOR } = require("../src/MetaPalette");
	const colours = new Map();
	JSON.stringify(require("../package.json"), (key, value) => {
		if (value && value.scope && value.settings) colours.set(value.scope, value.settings.foreground);
		return value;
	});
	assert.equal(colours.get("keyword.motion.rapid.gcode"), RAPID_COLOR);
	assert.equal(colours.get("keyword.motion.cut.gcode"), CUT_COLOR);
	// F goes with the cutting move it belongs to.
	assert.equal(colours.get("support.feed.f.gcode"), CUT_COLOR);
});

test("Settings panel handles updates, resets (including object settings), commands, scopes, and errors", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	const posted = [];
	let receiveMessage, disposeHandler, revealed = 0;
	vscode.window.createWebviewPanel = () => ({
		webview: {
			html: "",
			onDidReceiveMessage: fn => { receiveMessage = fn; },
			postMessage: async msg => { posted.push(msg); return true; }
		},
		reveal: () => { revealed++; },
		onDidDispose: fn => { disposeHandler = fn; }
	});

	// Track update targets via inspect() for Global / Workspace / WorkspaceFolder scopes.
	const inspected = new Map();
	const updated = [];
	const origGetConfig = vscode.workspace.getConfiguration;
	vscode.workspace.getConfiguration = (section, scope) => {
		const base = origGetConfig(section, scope);
		return {
			...base,
			inspect: key => inspected.get(key),
			async update(key, value, target) {
				updated.push({ key, value, target });
				await base.update(key, value, target);
			}
		};
	};

	try {
		registerKaijuSettings({ subscriptions });
		const doc = host.makeTextDocument("G0 X0.\nM30", "settings-panel.nc");
		await host.showEditor(doc, 0);

		// Open creates panel; calling again reveals it and posts fresh data + focusKey.
		await vscode.commands.executeCommand("kaijuNC.settings", "kaijuNC.alerts.rapidFeed.enabled");
		assert.equal(revealed, 0);
		await vscode.commands.executeCommand("kaijuNC.settings", "kaijuNC.format.decimalPlaces");
		assert.equal(revealed, 1);
		assert.equal(posted.at(-1).type, "data");
		assert.equal(posted.at(-1).focusKey, "kaijuNC.format.decimalPlaces");

		// Update editable setting in WorkspaceFolder scope.
		inspected.set("kaijuNC.format.decimalPlaces", { workspaceFolderValue: 2 });
		await receiveMessage({ type: "update", key: "kaijuNC.format.decimalPlaces", value: 4 });
		assert.deepEqual(updated.at(-1), { key: "kaijuNC.format.decimalPlaces", value: 4, target: vscode.ConfigurationTarget.WorkspaceFolder });

		// Update default machine profile routes through setCurrentMachine.
		await receiveMessage({ type: "update", key: "kaijuNC.machineProfiles.defaultProfile", value: "generic" });

		// Reset works on BOTH editable settings and non-editable object settings (e.g. modalNames).
		inspected.set("kaijuNC.sense.modalNames", { workspaceValue: { G0: "Fast" } });
		await receiveMessage({ type: "reset", key: "kaijuNC.sense.modalNames" });
		assert.deepEqual(updated.at(-1), { key: "kaijuNC.sense.modalNames", value: undefined, target: vscode.ConfigurationTarget.Workspace });

		// Invalid update posts an error back to the webview instead of throwing.
		await receiveMessage({ type: "update", key: "kaijuNC.format.decimalPlaces", value: 99 });
		assert.equal(posted.at(-1).type, "error");
		assert.match(posted.at(-1).message, /largest allowed value/);

		// openJson and whitelisted commands execute through VS Code commands.
		host.executed.length = 0;
		await receiveMessage({ type: "openJson", key: "kaijuNC.sense.modalNames" });
		await receiveMessage({ type: "command", command: "kaijuNC.codex" });
		await receiveMessage({ type: "command", command: "not.allowed" });
		assert.deepEqual(host.executed.map(item => item.id), ["workbench.action.openSettings", "kaijuNC.codex"]);

		// Ignore malformed messages and refresh on configuration changes.
		await receiveMessage(null);
		const beforeConfig = posted.length;
		await host.fire("configuration", { affectsConfiguration: prefix => prefix === "kaijuNC" });
		assert.ok(posted.length > beforeConfig);

		disposeHandler();
	} finally {
		vscode.workspace.getConfiguration = origGetConfig;
		for (const item of subscriptions) item.dispose();
		configurationValues.clear();
	}
});

test("settingsClient drives filters, live picture redraws, resets, commands, focus flash, and errors directly", () => {
	configurationValues.clear();
	configurationValues.set("kaijuNC.alerts.rapidFeed.enabled", false);
	const pageData = getPageData();
	const elements = new Map();
	const filterButtons = ["core", "changed", "all"].map(name => ({
		dataset: { filter: name },
		active: name === "all",
		getAttribute: attr => attr === "data-filter" ? name : null,
		classList: { toggle(cls, force) { this._active = force; } }
	}));
	const pictureNode = {
		innerHTML: "",
		getAttribute: attr => attr === "data-picture" ? "pathStyle" : attr === "data-picture-key" ? "kaijuNC.vision.lineThickness" : null
	};
	const makeEl = id => ({
		id, innerHTML: "", textContent: "", listeners: {},
		classList: { added: [], removed: [], add(c) { this.added.push(c); }, remove(c) { this.removed.push(c); } },
		addEventListener(type, fn) { this.listeners[type] = fn; },
		scrollIntoView() { this.scrolled = true; }
	});
	const saved = { document: global.document, window: global.window, acquireVsCodeApi: global.acquireVsCodeApi, setTimeout: global.setTimeout };
	const posted = [];
	const docListeners = {};
	const winListeners = {};
	try {
		global.document = {
			getElementById(id) {
				if (id === "pageData") return { textContent: JSON.stringify({ data: pageData, focusKey: "kaijuNC.alerts.rapidFeed.enabled" }) };
				if (!elements.has(id)) elements.set(id, makeEl(id));
				return elements.get(id);
			},
			querySelectorAll(selector) {
				if (selector === "[data-filter]") return filterButtons;
				if (selector === "[data-picture]") return [pictureNode];
				return [];
			},
			addEventListener(type, fn) { docListeners[type] = fn; },
			body: { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }
		};
		global.window = { scrollY: 12, scrollTo() {}, addEventListener(type, fn) { winListeners[type] = fn; } };
		global.acquireVsCodeApi = () => ({ postMessage: msg => posted.push(msg) });
		global.setTimeout = fn => { fn(); return 1; };

		settingsClient(settingsPictures());

		assert.equal(global.document.body.attrs["data-ready"], "true");
		assert.equal(elements.get("setting-kaijuNC.alerts.rapidFeed.enabled").scrolled, true);

		// Filter buttons: core, changed, all.
		for (const button of filterButtons) {
			docListeners.click({ target: { closest: () => button } });
		}
		// Click reset, openJson, and command buttons.
		docListeners.click({ target: { closest: () => ({ getAttribute: a => a === "data-reset" ? "kaijuNC.alerts.rapidFeed.enabled" : null }) } });
		docListeners.click({ target: { closest: () => ({ getAttribute: a => a === "data-json" ? "kaijuNC.sense.modalNames" : null }) } });
		docListeners.click({ target: { closest: () => ({ getAttribute: a => a === "data-command" ? "kaijuNC.codex" : null }) } });
		assert.deepEqual(posted.map(m => m.type), ["reset", "openJson", "command"]);

		// Number, string, and boolean change handlers + live number input redraw.
		const main = elements.get("main");
		main.listeners.change({ target: { checked: true, getAttribute: a => a === "data-key" ? "kaijuNC.alerts.rapidFeed.enabled" : null } });
		main.listeners.change({ target: { value: "2", getAttribute: a => a === "data-key" ? "kaijuNC.format.decimalPlaces" : null } });
		main.listeners.change({ target: { value: "canvas", getAttribute: a => a === "data-key" ? "kaijuNC.vision.renderer" : null } });
		main.listeners.input({ target: { type: "number", value: "4", getAttribute: a => a === "data-key" ? "kaijuNC.vision.lineThickness" : null } });
		assert.match(pictureNode.innerHTML, /stroke-width="8"/);

		// Incoming data & error messages re-render cleanly.
		winListeners.message({ data: { type: "error", key: "kaijuNC.format.decimalPlaces", message: "Bad number" } });
		assert.match(main.innerHTML, /Bad number/);
		winListeners.message({ data: { type: "data", data: pageData, focusKey: "kaijuNC.format.decimalPlaces" } });
	} finally {
		for (const [key, value] of Object.entries(saved)) {
			if (value === undefined) delete global[key];
			else global[key] = value;
		}
		configurationValues.clear();
	}
});
