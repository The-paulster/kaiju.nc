const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { GENERIC_MACHINE_PROFILE, normalizeMachineProfiles } = require("../src/MetaMachineMode");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { registerKaijuQuickToggles } = require("../src/kaijuQuickToggles");
const manifest = require("../package.json");
const { getMachinePresets } = require("../src/MetaMachinePresets");

const PROFILES = "kaijuNC.machineProfiles.customProfiles";
const CURRENT = "kaijuNC.machineProfiles.defaultProfile";
const ENABLED = "kaijuNC.alerts.safety.enabled";

function use(fields) {
	configurationValues.set(PROFILES, [{ ...GENERIC_MACHINE_PROFILE, id: "safety", label: "Safety test", machineMode: "mill", ...fields }]);
	configurationValues.set(CURRENT, "safety");
}

function warnings(source, kind) {
	let diagnostics;
	updateDiagnostics(makeDocument(source), { set(uri, value) { diagnostics = value; }, delete() {} });
	return diagnostics.filter(diagnostic => diagnostic.code === kind);
}

const lines = (source, kind) => warnings(source, kind).map(diagnostic => diagnostic.range.start.line);

test.afterEach(() => {
	for (const key of [PROFILES, CURRENT, ENABLED]) configurationValues.delete(key);
});

test("tool change Z observes inclusive bounds and the selected coordinate frame", () => {
	const source = "G0 Z-151\nM6\nG0 Z-150\nM6\nG0 Z-100\nM6\nG0 Z-99\nM6\nM30";
	use({ toolChangeZ: -150, toolChangeMaxZ: -100 });
	assert.deepEqual(lines(source, "toolChangeZ"), [1, 7]);
	assert.match(warnings(source, "toolChangeZ")[1].message, /above.*-100/);
	use({ toolChangeZ: -150, toolChangeMaxZ: -100, toolChangeZFrame: "machine" });
	assert.deepEqual(lines(source, "toolChangeZ"), [], "an unknown work offset leaves machine Z unknown");
	assert.deepEqual(lines("G53 G0 Z-99\nM6\nM30", "toolChangeZ"), [1]);
	use({ toolChangeMaxZ: -100, toolChangeZFrame: "machine", workOffsets: { G54: { z: -120 } } });
	assert.deepEqual(lines("G0 Z21\nM6\nM30", "toolChangeZ"), [1]);
});

test("tool change Z is read in another frame only when both frames are placed", () => {
	// A minimum no Z reaches reports every Z that is known, with its value.
	const measured = (source, fields) => {
		use({ toolChangeZ: 1e9, ...fields });
		return warnings(`${source}\nM30`, "toolChangeZ").map(warning => Number(/Z(-?[\d.]+),/.exec(warning.message)[1]));
	};
	const G54 = { workOffsets: { G54: { z: -300 } } };
	const both = { workOffsets: { G54: { z: -300 }, G55: { z: -250 } } };
	const machine = fields => ({ toolChangeZFrame: "machine", ...fields });

	assert.deepEqual(measured("G54 G0 Z50\nG55\nM6", {}), [], "neither offset is known");
	assert.deepEqual(measured("G54 G0 Z50\nG55\nM6", G54), [], "G55 isn't known");
	assert.deepEqual(measured("G54 G0 Z50\nG55\nM6", both), [0]);
	assert.deepEqual(measured("G54 G0 Z50\nG53 G0 X0\nM6", {}), [50], "X in G53 leaves Z in G54");
	assert.deepEqual(measured("G10 L2 P1 Z-300\nG53 G0 Z0\nM6", {}), [300], "an offset the program sets");
	assert.deepEqual(measured("G54 G0 Z50\nG10 L2 P1 Z-250\nM6", G54), [0], "the tool stays where it is");
	assert.deepEqual(measured("G54 G0 Z50\nG10 L2 P1 Z-250\nM6", {}), [], "where it is wasn't known");
	assert.deepEqual(measured("G54 G0 Z50\nG10 L2 P1 Z#1\nM6", G54), []);
	assert.deepEqual(measured("G54.1 P1\nG0 Z50\nM6", {}), [50]);
	assert.deepEqual(measured("G54.1 P1\nG0 Z50\nG54.1 P2\nM6", {}), []);

	assert.deepEqual(measured("G53 G0 Z-10\nG54 G0 X5\nM6", machine()), [-10]);
	assert.deepEqual(measured("G54 G0 Z50\nG55\nM6", machine(G54)), [-250]);
	assert.deepEqual(measured("G55 G0 Z50\nM6", machine(G54)), []);
	assert.deepEqual(measured("G54 G0 Z50\nG10 L2 P1 Z-300\nM6", machine()), [], "set after the move");
	assert.deepEqual(measured("G54.1 P1\nG0 Z50\nM6", machine(G54)), [], "an extended offset isn't known");
	assert.deepEqual(measured("G53 G0 X0 Z-10\nT0202", machine({ machineMode: "latheDiameter" })), [-10]);

	// One chosen work offset, whichever is active at the change.
	const inG54 = fields => ({ toolChangeZFrame: "G54", ...fields });
	assert.deepEqual(measured("G54 G0 Z50\nG55\nM6", inG54()), [50], "reached in G54: no offsets needed");
	assert.deepEqual(measured("G55 G0 Z50\nM6", inG54()), [], "reached in G55: G54 and G55 aren't known");
	assert.deepEqual(measured("G55 G0 Z20\nM6", inG54(both)), [70]);
	assert.deepEqual(measured("G53 G0 Z-250\nM6", inG54(G54)), [50]);
	assert.deepEqual(measured("G54 G0 X100 Z50\nG55\nT0202", inG54({ machineMode: "latheDiameter" })), [50]);
	use({ toolChangeZ: 100, toolChangeZFrame: "G54" });
	assert.match(warnings("G55 G54 G0 Z50\nM6\nM30", "toolChangeZ")[0].message, /^Tool change at G54 Z50, below/);
	assert.throws(() => normalizeMachineProfiles([{ ...GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", toolChangeZFrame: "G60" }]),
		/valid toolChangeZFrame/);
});

test("cutting feed uses execution order, active units and the feed mode", () => {
	use({ maxCuttingFeed: 500 });
	assert.deepEqual(lines("G21 G0 X0 Y0 Z0\nGOTO10\nG1 X20 F900\nN10 G20 G1 X1 F20\nG93 G1 X2 F30\nM30", "excessiveFeed"), [3, 4]);
	assert.match(warnings("G20\nG1 X1 F20\nM30", "excessiveFeed")[0].message, /508 mm\/min/);
	assert.match(warnings("G21 G0 X0 Y0 Z0\nG93 G1 X50 F20\nM30", "excessiveFeed")[0].message, /1000 mm\/min/);
	assert.deepEqual(lines("G0 X0 Y0 Z0\nG31 Z-10 F800\nG0 X10 F800\nM30", "excessiveFeed"), []);
	use({ maxCuttingFeed: 200, cuttingFeedUnits: "inch" });
	for (const [units, expected] of [["", [1]], ["G20 ", [1]], ["G21 ", []]]) assert.deepEqual(lines(`${units}G0 X0 Y0 Z0\nG1 X5 F300\nG1 X6 F150\nM30`, "excessiveFeed"), expected, `${units}without G20 or G21 a feed is in the limit's unit`);
	use({ maxCuttingFeed: 500, machineMode: "latheDiameter" });
	assert.match(warnings("G97 S3000 M3\nG99 G1 Z-10 F0.2\nM30", "excessiveFeed")[0].message, /600 mm\/min/);
});

test("RPM warnings check fixed requests before capping and CSS peaks after capping", () => {
	use({ machineMode: "latheDiameter", maxSpindleRpm: 3200, spindleWarningRpm: 3000, maxCuttingFeed: 600, requireCssLimit: true });
	assert.deepEqual(lines("G97 S4000 M3\nM30", "excessiveSpindleRpm"), [0]);
	const css = limit => `G0 X100 Z0\nG50 S${limit}\nG96 S200 M3\nG99 G1 X10 F0.2\nM30`;
	assert.deepEqual(lines(css(2800), "excessiveSpindleRpm"), []);
	assert.deepEqual(lines(css(2800), "excessiveFeed"), []);
	assert.deepEqual(lines(css(3200), "excessiveSpindleRpm"), [3]);
	assert.match(warnings(css(3200), "excessiveFeed")[0].message, /640 mm\/min/);
	assert.deepEqual(lines(css(3200), "missingCssLimit"), []);
	const missingLimit = "G0 X100 Z0\nG50 X100 Z0\nG96 S200\nM3\nG0 X30\nG97 S800\nG96 S200\nM30";
	assert.deepEqual(lines(missingLimit, "missingCssLimit"), [3, 6]);
	assert.match(warnings(missingLimit, "missingCssLimit")[0].message, /G50/);
	assert.deepEqual(lines("G50 S#500\nG96 S200 M3\nM30", "missingCssLimit"), []);
});

test("stopped spindle checks understand starts, stops, probing and inherited entry state", () => {
	use({ warnMillSpindleStopped: true });
	const source = "G0 X0 Y0 Z0\nG31 Z1 F100\nG1 Z2\nZ3\nM3 S2000\nZ4\nM5\nZ5\nZ6\nM30";
	assert.deepEqual(lines(source, "spindleStopped"), [2, 7]);
	assert.deepEqual(lines("G1 Z1 F100\nM99", "spindleStopped"), []);
	assert.deepEqual(lines("M5\nG1 Z1 F100\nM99", "spindleStopped"), [1]);
	assert.deepEqual(lines("M3 S2000\nG65 P789\nG1 Z1 F100\nM30", "spindleStopped"), []);

	use({ machineMode: "latheDiameter", gCodeDialectId: "dmgMori", warnLatheSpindleStopped: true, warnLiveToolStopped: true });
	const millTurn = "G0 X40 Z0\nG98\nG1 Z1 F100\nM45\nG1 Z2\nM13 S1000\nG1 Z3\nM5\nG1 Z4\nM46\nM3 S600\nG1 Z5\nM30";
	assert.deepEqual(lines(millTurn, "spindleStopped"), [2, 4, 8]);
	assert.deepEqual(warnings(millTurn, "spindleStopped").map(warning => warning.message), [
		"Cutting move with the lathe main spindle stopped.",
		"Cutting move with the live tool stopped.",
		"Cutting move with the live tool stopped."
	]);

	// With the live tool stopped and the C axis off, a cut turns again.
	for (const end of ["M5\nM46", "M46\nM5", "M5 M46"]) {
		const source = `G0 X40 Z0\nG98 M45\nM13 S1000\nG1 Z1 F100\n${end}\nT0303\nG99 G96 S250\nG1 Z-10. F0.1\nM30`;
		assert.deepEqual(warnings(source, "spindleStopped").map(warning => warning.message), ["Cutting move with the lathe main spindle stopped."], end);
		assert.deepEqual(lines(source.replace("G96 S250", "G96 S250 M3"), "spindleStopped"), [], end);
	}
	assert.match(warnings("G0 X40 Z0\nG98 M45\nM13 S1000\nG1 Z1 F100\nM5\nM46\nM45\nG1 Z2\nM30", "spindleStopped")[0].message, /live tool/, "but not with the C axis on again");

	// A live tool with its own stop leaves a running main spindle to turn with.
	use({ machineMode: "latheDiameter", gCodeDialectId: "dmgMori", warnLatheSpindleStopped: true, warnLiveToolStopped: true,
		bindings: { lathe: { "liveTool.stop": { code: 15, letter: "M" } } } });
	assert.deepEqual(lines("G0 X50 Z2\nG97 S1000 M3\nG1 Z-5 F0.2\nS2000 M13\nG1 Z-10\nM15\nG1 Z-15\nM30", "spindleStopped"), []);
	assert.deepEqual(warnings("G0 X50 Z2\nS2000 M13\nG1 Z-10 F0.2\nM15\nG1 Z-15\nM30", "spindleStopped").map(warning => warning.message),
		["Cutting move with the live tool stopped."]);
});

test("rigid tapping under M29 needs no spindle start, until G80 or a motion code", () => {
	use({ warnMillSpindleStopped: true });
	const start = "G0 X0. Y0. Z5.\nM5\n";
	for (const block of ["M29 S500\nG84 X10. Z-10. R2. F750.\nX20.\nG80", "M29 S500\nG74 X10. Z-10. R2. F750.\nG80", "G84 X10. Z-10. R2. F750. M29 S500\nG80"]) {
		assert.deepEqual(lines(`${start}${block}\nM30`, "spindleStopped"), [], block);
	}
	assert.deepEqual(lines(`${start}G84 X10. Z-10. R2. F750.\nG80\nM30`, "spindleStopped"), [2], "tapping without M29 needs M3 on FANUC");
	assert.deepEqual(lines(`${start}M29 S500\nG81 X10. Z-10. R2. F750.\nG80\nM30`, "spindleStopped"), [3], "only tapping drives the spindle");
	for (const end of ["G80", "G0 X0."]) {
		assert.deepEqual(lines(`${start}M29 S500\nG84 X10. Z-10. R2. F750.\n${end}\nG84 X10. Z-10. R2. F750.\nG80\nM30`, "spindleStopped"), [5], end);
	}
	assert.deepEqual(lines(`${start}M29 S500\nG84 X10. Z-10. R2. F750.\nG80\nG1 Z-1. F100.\nM30`, "spindleStopped"), [5]);
});

test("a tool change stops a mill's spindle, and a Haas G84 starts it", () => {
	const cut = "G0 X0. Y0. Z5.\nG1 Z-1. F100.\nG0 Z50.";
	use({ warnMillSpindleStopped: true });
	assert.deepEqual(lines(`T1 M6\nS1000 M3\n${cut}\nT2 M6\n${cut}\nM30`, "spindleStopped"), [7]);
	assert.deepEqual(lines(`T1 M6\nS1000 M3\n${cut}\nT2 M6\nS900 M3\n${cut}\nM30`, "spindleStopped"), []);
	assert.deepEqual(lines(`T1 M6 S1000 M3\n${cut}\nT2 M3 M6\n${cut}\nT3\n${cut}\nM30`, "spindleStopped"), [], "M3 beside it, and a T alone");
	const tap = "T1 M6\nS1000 M3\nG0 X0. Y0. Z5.\nT2 M6\nG84 Z-10. R2. F750. S500\nG80\nG74 Z-10. R2. F750.\nG80\nM30";
	assert.deepEqual(lines(tap, "spindleStopped"), [4]);
	const { machine } = getMachinePresets().find(item => item.preset.id === "haas-ngc-mill");
	use({ warnMillSpindleStopped: true, gCodeDialectId: machine.gCodeDialectId, bindings: machine.bindings });
	assert.deepEqual(lines(tap, "spindleStopped"), [6], "the manual says it of G84 only");
});

test("Safety Alerts pauses and restores the configured warnings together", async () => {
	use({ machineMode: "latheDiameter", gCodeDialectId: "dmgMori", toolChangeZ: 100, maxCuttingFeed: 100,
		spindleWarningRpm: 3000, requireCssLimit: true, warnLatheSpindleStopped: true, warnLiveToolStopped: true });
	const source = "G0 X100 Z0\nT0202\nG98 G1 Z-5\nG97 S4000 M3\nG96 S100\nG1 Z-10 F200\nM5\nM45\nG1 Z-15 F50\nM30";
	const contexts = new Map();
	const commands = new Map();
	const editor = { document: makeDocument(source) };
	vscode.commands = {
		registerCommand(name, run) { commands.set(name, run); return { dispose() {} }; },
		async executeCommand(command, key, value) { if (command === "setContext") contexts.set(key, value); }
	};
	vscode.window.activeTextEditor = editor;
	vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() {} });
	vscode.window.showInformationMessage = () => {};
	vscode.workspace.onDidChangeConfiguration = () => ({ dispose() {} });
	registerKaijuQuickToggles({ subscriptions: [] });

	for (const suffix of ["On", "Off"]) {
		const command = `kaijuNC.quickToggle.safety${suffix}`;
		assert.ok(manifest.contributes.menus["kaijuNC.quickTogglesMenu"].some(entry => entry.command === command));
		assert.equal(commands.has(`kaijuNC.quickToggle.toolChangeZ${suffix}`), false);
	}
	const context = "kaijuNC.quickToggle.safetyEnabled";
	const check = enabled => {
		for (const kind of ["toolChangeZ", "excessiveFeed", "excessiveSpindleRpm", "missingCssLimit", "spindleStopped"]) {
			assert.equal(warnings(source, kind).length > 0, enabled, kind);
		}
		assert.equal(warnings(source, "missingFeed").length, 1);
	};
	assert.equal(contexts.get(context), true);
	check(true);
	await commands.get("kaijuNC.quickToggle.safetyOn")();
	assert.equal(configurationValues.get(ENABLED), false);
	assert.equal(contexts.get(context), false);
	check(false);
	await commands.get("kaijuNC.quickToggle.safetyOff")();
	assert.equal(contexts.get(context), true);
	check(true);
});
