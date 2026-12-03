const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { configurationValues } = require("./helpers");
const { getPageData, validateUpdate, renderSettingsHtml } = require("../src/kaijuSettings");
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
	const values = { "kaijuNC.vision.lineThickness": 3, "kaijuNC.vision.xzOrientation": "zRightXUp", "kaijuNC.warpaint.backgroundIntensity": 0.2 };
	assert.match(pictures.pathStyle(values), /stroke-width="6"/);
	assert.match(pictures.orientation(values, "kaijuNC.vision.xzOrientation"), /aria-label="Z points right, X points up"/);
	assert.match(pictures.warpaint(values), /fill-opacity="0.2"/);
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
	assert.match(html, /Impossible arcs<span class="badge core">Core<\/span>/);
	assert.match(html, /Live example: Format Document with your settings/);
	assert.match(html, /<div class="picture" data-picture="pathStyle"/);
	assert.match(html, /<label class="switch"><input type="checkbox" id="control-kaijuNC-alerts-rapidFeed-enabled"[^>]* checked/);
	assert.match(html, /data-json="kaijuNC\.machineProfiles\.customProfiles">Edit in settings\.json/);
	assert.match(page.nav.innerHTML, /href="#group-vision"/);
	assert.equal(page.documentDouble.body.attributes["data-ready"], "true", "the page marks itself ready once handlers are attached");
	page.search.listeners.input({ target: { value: "rapid" } });
	assert.match(page.main.innerHTML, /Feed on a rapid/);
	assert.doesNotMatch(page.main.innerHTML, /Warpaint/);
	page.search.listeners.input({ target: { value: "nothing-matches-this" } });
	assert.match(page.main.innerHTML, /No settings match/);
	const checkbox = { checked: false, type: "checkbox", getAttribute: name => name === "data-key" ? "kaijuNC.alerts.rapidFeed.enabled" : null };
	page.main.listeners.change({ target: checkbox });
	assert.deepEqual(JSON.parse(JSON.stringify(page.messages.at(-1))), { type: "update", key: "kaijuNC.alerts.rapidFeed.enabled", value: false });
	page.search.listeners.input({ target: { value: "" } });
	page.windowDouble.listeners.message({ data: { type: "error", key: "kaijuNC.alerts.rapidFeed.enabled", message: "Choose on or off." } });
	assert.match(page.main.innerHTML, /<span class="error" role="alert">Choose on or off\.<\/span>/);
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

test("the G0 and G1 syntax colours are the shared toolpath colours", () => {
	const { RAPID_COLOR, CUT_COLOR } = require("../src/MetaPalette");
	const colours = new Map();
	JSON.stringify(require("../package.json"), (key, value) => {
		if (value && value.scope && value.settings) colours.set(value.scope, value.settings.foreground);
		return value;
	});
	assert.equal(colours.get("keyword.motion.rapid.gcode"), RAPID_COLOR);
	assert.equal(colours.get("keyword.motion.cut.gcode"), CUT_COLOR);
});
