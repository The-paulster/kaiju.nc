// Hover definitions: what a code is on this machine, and its Codex page.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const { CODEX_TOPICS } = require("../src/kaijuCodex");
const { provideKaijuSenseHover } = require("../src/kaijuSense/hover");
const { Position } = host;

test.before(() => host.activate());
test.beforeEach(() => {
	configurationValues.clear();
	vscode.window.activeColorTheme = { kind: 2 };
	vscode.ColorThemeKind = { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 };
});

let documents = 0;
async function open(source, { mode = "mill", settings } = {}) {
	const document = host.makeTextDocument(source, `definitions-${documents++}.nc`);
	if (settings) {
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...machine.GENERIC_MACHINE_PROFILE, id: "own", label: "Own", machineMode: mode, ...settings }]);
		await machine.setMachineProfile(document, "own");
	} else await machine.setMachineMode(document, mode);
	await host.showEditor(document, 0);
	return document;
}

const readable = hover => hover && (hover.contents[0] || hover.contents).value.replace(/<\/td>/g, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
	.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/\s+/g, " ").replace(" KAIJU Sense", "").trim();
const topicOf = hover => {
	const link = /command:kaijuNC\.codex\?([^"]*)"/.exec((hover.contents[0] || hover.contents).value);
	return link ? JSON.parse(decodeURIComponent(link[1]))[0] : undefined;
};
async function define(source, code, options, line = 0) {
	const document = await open(source, options);
	const hover = await provideKaijuSenseHover(document, new Position(line, document.lineAt(line).text.indexOf(code)));
	return hover && [readable(hover), topicOf(hover)];
}

test("a code's hover is what it is, and a Codex link if it has a page", async () => {
	for (const [source, code, text, topic, options] of [
		["G21 G90 G94", "G90", "G90 Absolute programming"],
		["N10G21G90M08", "M08", "M08 Flood coolant on"],
		["G40", "G40", "G40 Cutter radius compensation cancel"],
		["G40", "G40", "G40 Tool nose radius compensation cancel", undefined, { mode: "latheDiameter" }],
		["G99 G81 X1. Z-5. R1. F100.", "G81", "G81 Drilling - FANUC Codex", "cycle.mill.fanuc.drilling"],
		["G71 U1. R.5", "G71", "G71 OD/ID roughing, two-block - FANUC Codex", "cycle.lathe.fanuc.roughingTwoBlock", { mode: "latheDiameter" }],
		["G80", "G80", "G80 Canned cycle cancel Codex", "cannedCycles"],
		["M98 P1000", "M98", "M98 Subprogram call Codex", "subprograms"],
		["G65 P9000 M3.", "G65", "G65 Macro call Codex", "subprograms"],
		["G91 G28 Z0.", "G28", "G28 Reference position return (via intermediate point) Codex", "machineMode"],
		["G50 S2000", "G50", "G50 Maximum spindle speed clamp", undefined, { mode: "latheDiameter" }],
		["G50 X100. Z100.", "G50", "G50 Coordinate system setting (current position) Codex", "machineMode", { mode: "latheDiameter" }],
		["M30", "M30", "M30 Program end and rewind"],
		["T1 M06", "M06", "M06 Tool change"],
		["M99", "M99", "M99 Subprogram return Codex", "subprograms"]
	]) assert.deepEqual(await define(source, code, options), [text, topic], source);
});

test("only a code that means something here has a definition", async () => {
	for (const [source, code, options] of [["(G21)", "G21"], ["G65 P9000 M3.", "M3"], ["M88", "M88"], ["G187", "G187"], ["G68", "G68", { mode: "latheDiameter" }], ["M97 P10", "M97"], ["#1=#2MOD3", "M"], ["GOTO 10", "G"], ["X10.", "X"], ["G#1", "G"]]) {
		assert.equal(await define(source, code, options), undefined, source);
	}
	configurationValues.set("kaijuNC.sense.enabled", false);
	assert.equal(await define("G21", "G21"), undefined, "Sense off");
});

test("definitions follow the machine: its codes, its names and its own commands", async () => {
	const settings = {
		bindings: { mill: { [dialect.G_CODE_OPERATIONS.COOLANT_FLOOD]: { code: 88, letter: "M" }, [dialect.G_CODE_OPERATIONS.UNITS_INCH]: null } },
		codeNames: { "coolant.flood": "Through <spindle>" }, nonMotionCodes: "G325, M25", m97LocalCall: true
	};
	assert.deepEqual(await define("M88", "M88", { settings }), ["M88 Through <spindle>", undefined]);
	assert.equal(await define("M8", "M8", { settings }), undefined);
	assert.equal(await define("G20", "G20", { settings }), undefined);
	assert.deepEqual(await define("M97 P10", "M97", { settings }), ["M97 Local subprogram call Codex", "subprograms"]);
	assert.deepEqual(await define("G325 W1. M8", "G325", { settings }), ["G325 Machine command", undefined]);
	assert.deepEqual(await define("M25", "M25", { settings }), ["M25 Machine command", undefined]);
	configurationValues.set("kaijuNC.sense.modalNames", { M25: "Tailstock forward", M123: "Parts catcher", M88: "Not this" });
	assert.deepEqual(await define("M25", "M25", { settings }), ["M25 Tailstock forward", undefined]);
	assert.deepEqual(await define("M123", "M123", { settings }), ["M123 Parts catcher", undefined]);
	assert.deepEqual(await define("M88", "M88", { settings }), ["M88 Through <spindle>", undefined]);
	assert.equal(await define("M88", "M88", { settings: { ...settings, gCodeDialectId: "missing" } }), undefined, "an unavailable machine");
	configurationValues.delete("kaijuNC.sense.modalNames");
	const named = { ...settings, nonMotionCodes: "G325, M25, M80", nonMotionCodeLabels: { M80: { name: "Open <door>", group: "Door" }, G325: { name: "Tailstock" } } };
	assert.deepEqual(await define("M80", "M80", { settings: named }), ["M80 Open <door>", undefined]);
	assert.deepEqual(await define("G325 W1.", "G325", { settings: named }), ["G325 Tailstock", undefined]);
	assert.deepEqual(await define("M25", "M25", { settings: named }), ["M25 Machine command", undefined]);
});

test("a move keeps its own hover", async () => {
	const move = await define("G90 G0 X0. Y0. Z0.\nG1 X5. F100.", "G1", undefined, 1);
	assert.match(move[0], /^G1 Linear feed .*Path length 5\.000/);
	assert.deepEqual(await define("G90 G0 X0. Y0. Z0.\nG1 G4 X5.", "G1", undefined, 1), ["G1 Linear interpolation", undefined], "a dwell");
});

test("every operation has a definition, and every Codex topic has a page", () => {
	for (const [operation, { label, codexTopic }] of Object.entries(dialect.G_CODE_OPERATION_DEFINITIONS)) {
		assert.ok(label, operation);
		if (codexTopic) assert.ok(CODEX_TOPICS[codexTopic], operation);
	}
	for (const [code, { label, codexTopic }] of Object.entries(dialect.FIXED_CODES)) {
		assert.ok(label, code);
		if (codexTopic) assert.ok(CODEX_TOPICS[codexTopic], code);
	}
});
