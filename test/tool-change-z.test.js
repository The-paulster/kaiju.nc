const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { registerKaijuQuickToggles } = require("../src/kaijuQuickToggles");
const manifest = require("../package.json");

const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const CURRENT = "kaijuNC.machineProfiles.defaultProfile";
const ENABLED = "kaijuNC.alerts.toolChangeZ.enabled";

function use(changes = {}) {
	const { id, ...base } = machine.GENERIC_MACHINE_PROFILE;
	configurationValues.set(MACHINES, [{ ...base, id: "shop", label: "Shop", machineMode: "latheDiameter", toolChangeZ: 100, ...changes }]);
	configurationValues.set(CURRENT, "shop");
}

const useMill = changes => use({ machineMode: "mill", ...changes });

function lines(source) {
	return warningsFor(source).map(warning => warning.range.start.line);
}

function warningsFor(source) {
	let warnings = [];
	updateDiagnostics(makeDocument(source), { set(uri, value) { warnings = value; }, delete() {} });
	return warnings.filter(warning => warning.code === "toolChangeZ");
}

test.afterEach(() => { for (const key of [MACHINES, CURRENT, ENABLED]) configurationValues.delete(key); });

test("a lathe tool change below the machine's Z is a caution on its T word", () => {
	use();
	const [warning, ...rest] = warningsFor("G0 X50. Z2.\nT0202\nG0 Z100.\nT0303\nM30");
	assert.equal(rest.length, 0);
	assert.equal(warning.severity, 1);
	assert.deepEqual([warning.range.start.line, warning.range.start.character, warning.range.end.character], [1, 0, 5]);
	assert.match(warning.message, /Tool change at Z2, below .* Z of 100\./);
});

test("the lathe turret indexes before the block's move, and only for another station", () => {
	use();
	assert.deepEqual(lines("G0 Z2.\nG0 Z200. T0202\nM30"), [1]);
	assert.deepEqual(lines("G0 Z200.\nT0202\nG0 Z2.\nT0200\nT0212\nT0\nT212\nM30"), []);
	assert.deepEqual(lines("G0 Z200.\nT0202\nG0 Z2.\nT0200\nT0404\nM30"), [4]);
	assert.deepEqual(lines("G0 Z120.\nG0 W-30.\nT0202\nM30"), [2], "W moves Z");
});

test("a mill changes on M6, after the block's move", () => {
	useMill();
	assert.deepEqual(lines("G0 Z5.\nT2\nM6\nM30"), [2], "T alone only preselects");
	assert.deepEqual(lines("G0 Z5.\nG0 Z150.\nT2 M06\nM30"), []);
	assert.deepEqual(lines("G0 Z5.\nG0 Z150. T2 M6\nM30"), []);
	assert.deepEqual(lines("G0 Z5. T2 M6\nM30"), [0]);
});

test("Z that isn't known gives no finding, and a new Z resumes the check", () => {
	useMill();
	for (const source of ["T1 M6", "G0 Z#500\nM6", "G0 Z5.\nG0 Z#500\nM6", "G0 Z5.\nM98 P9000\nM6", "G0 Z5.\nG65 P9000 T4\nM6",
		"G0 Z5.\nG91 G30 Z0\nM6", "G91 G0 Z5.\nM6"]) assert.deepEqual(lines(`${source}\nM30`), [], source);
	assert.deepEqual(lines("G0 Z5.\nG91 G28 Z0\nM6\nG90 G0 Z3.\nM6\nM30"), [4]);
	use();
	assert.deepEqual(lines("G0 Z5.\nG65 P9000 T4\nM30"), [], "T is a macro argument");
	assert.deepEqual(lines("G0 Z5.\nG28 U0 W0\nT0202\nM30"), []);
});

test("machine positions are judged in the work frame when its Z offset is set", () => {
	useMill();
	assert.deepEqual(lines("G0 Z5.\nG53 G0 Z-450.\nM6\nM30"), [], "no offset");
	useMill({ workOffsets: { G54: { z: -400 } } });
	assert.deepEqual(lines("G0 Z5.\nG53 G0 Z0\nM6\nM30"), [], "Z400 in G54");
	const [warning] = warningsFor("G0 Z5.\nG53 G0 Z-380.\nM6\nM30");
	assert.match(warning.message, /Z20,/);
	assert.deepEqual(lines("G0 Z5.\nG91 G28 Z0\nM6\nM30"), []);
});

test("it follows executed lines and marks a looped line once", () => {
	useMill();
	assert.deepEqual(lines("G0 Z5.\nGOTO10\nM6\nN10 G0 Z200.\nM6\nM30"), []);
	assert.deepEqual(lines("#1=0\nWHILE[#1LT3]DO1\nG0 Z5.\nM6\n#1=#1+1\nEND1\nM30"), [3]);
});

test("a blank Z or the switch turns it off, and bad values are rejected", () => {
	const source = "G0 Z5.\nM6\nM30";
	useMill({ toolChangeZ: null });
	assert.deepEqual(lines(source), []);
	useMill({ toolChangeZ: undefined });
	assert.equal(machine.normalizeMachineProfiles(configurationValues.get(MACHINES))[0].toolChangeZ, null);
	useMill({ toolChangeZ: 0 });
	assert.deepEqual(lines(source), []);
	assert.deepEqual(lines("G0 Z-5.\nM6\nM30"), [1], "0 is a real limit");
	useMill({ toolChangeZ: "100" });
	assert.throws(() => machine.normalizeMachineProfiles(configurationValues.get(MACHINES)), /Tool change Z/);
	useMill();
	configurationValues.set(ENABLED, false);
	assert.deepEqual(lines(source), []);
});

test("the quick toggle flips the setting and says when the machine has no Z", async () => {
	const commands = new Map();
	const messages = [];
	vscode.commands = { registerCommand(name, run) { commands.set(name, run); return { dispose() {} }; }, async executeCommand() {} };
	vscode.window.activeTextEditor = { document: makeDocument("M6") };
	vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() {} });
	vscode.window.showInformationMessage = text => messages.push(text);
	vscode.workspace.onDidChangeConfiguration = () => ({ dispose() {} });
	registerKaijuQuickToggles({ subscriptions: [] });
	useMill({ toolChangeZ: null });
	configurationValues.set(ENABLED, true);
	const flip = commands.get("kaijuNC.quickToggle.toolChangeZOn");
	await flip();
	assert.equal(configurationValues.get(ENABLED), false);
	await flip();
	useMill();
	await flip();
	await flip();
	assert.equal(messages[0], "Tool Change Z Alerts: Off.");
	assert.match(messages[1], /On\. This machine has no lowest tool change Z/);
	assert.equal(messages[3], "Tool Change Z Alerts: On.");
	for (const suffix of ["On", "Off"]) {
		const command = `kaijuNC.quickToggle.toolChangeZ${suffix}`;
		assert.ok(manifest.contributes.commands.some(entry => entry.command === command));
		assert.ok(manifest.contributes.menus["kaijuNC.quickTogglesMenu"].some(entry => entry.command === command));
	}
});

test("a tool change at a reference position the machine has set is checked", () => {
	const source = "G90 G54 G0 Z5.\nG91 G30 Z0\nM6\nM30";
	const offsets = { G54: { x: 0, y: 0, z: -300, c: 0 } };
	useMill({ toolChangeZ: 100, workOffsets: offsets });
	assert.deepEqual(lines(source), [], "not set: Z isn't known");
	useMill({ toolChangeZ: 100, workOffsets: offsets, referencePositions: { 2: { z: -250 } } });
	assert.deepEqual(lines(source), [2], "work Z50");
	useMill({ toolChangeZ: 100, workOffsets: offsets, referencePositions: { 2: { z: -20 } } });
	assert.deepEqual(lines(source), []);
});
