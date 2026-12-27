// Feed per revolution with the spindle stopped: Alert's caution and the time in Chronoblade
// and the hover. The machine's own stopped spindle switches are in safety-alerts.test.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument } = require("./helpers");
const { GENERIC_MACHINE_PROFILE } = require("../src/MetaMachineMode");
const { getMachinePresets } = require("../src/MetaMachinePresets");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { getAlertOptions } = require("../src/kaijuAlert/options");
const { analyzeChronobladeRange, analyzeVisionRange, estimateMotionAtLine } = require("../src/MetaMotionEngine");
require("../src/MetaCycleMacro");

const PROFILES = "kaijuNC.machineProfiles.customProfiles";
const CURRENT = "kaijuNC.machineProfiles.defaultProfile";
const ENABLED = "kaijuNC.alerts.stoppedFeed.enabled";
const NLX = { machineMode: "latheDiameter", gCodeDialectId: "dmgMori" };
const STOPPED = /spindle is stopped, so a feed per revolution doesn't move/;

function use(fields = NLX) {
	configurationValues.set(PROFILES, [{ ...GENERIC_MACHINE_PROFILE, id: "stopped", label: "Stopped", ...fields }]);
	configurationValues.set(CURRENT, "stopped");
}

const usePreset = id => use(getMachinePresets().find(item => item.preset.id === id).machine);

function warnings(source, code = "stoppedFeed") {
	let diagnostics = [];
	updateDiagnostics(makeDocument(source), { set(uri, value) { diagnostics = value; }, delete() {} });
	return diagnostics.filter(diagnostic => diagnostic.code === code);
}

const lines = (source, code) => warnings(source, code).map(diagnostic => diagnostic.range.start.line);

function cuts(source) {
	const document = makeDocument(source);
	return analyzeChronobladeRange(document, undefined, getAlertOptions(document)).rows.filter(row => row.type === "motion" && !row.rapid);
}

test.beforeEach(() => use());
test.afterEach(() => {
	for (const key of [PROFILES, CURRENT, ENABLED]) configurationValues.delete(key);
});

const TURNING = "G0 X50. Z2.\nG97 S1000 M3\nG99 G1 Z-5. F0.2\n";

test("a feed per revolution after the spindle stops is marked once for each stop, by default", () => {
	const source = `${TURNING}M5\nG1 Z-25.\nX52.\nM3\nZ-30.\nM5\nZ-35.\nM30`;
	assert.deepEqual(lines(source), [4, 9]);
	const [first] = warnings(source);
	assert.equal(first.message, "Feed per revolution with the lathe main spindle stopped: the axis won't move until it turns. Start it before this move.");
	assert.equal(source.split("\n")[4].slice(first.range.start.character, first.range.end.character), "G1");
	configurationValues.set(ENABLED, false);
	assert.deepEqual(lines(source), []);
});

test("surface speed, S0 and a spindle that never started count as stopped", () => {
	assert.deepEqual(lines("G0 X50. Z2.\nG50 S2000\nG96 S200 M3\nG99 G1 Z-5. F0.2\nM5\nG1 Z-25.\nM30"), [5]);
	assert.deepEqual(lines("G0 X50. Z2.\nG97 S0 M3\nG99 G1 Z-20. F0.2\nM30"), [2]);
	assert.deepEqual(lines("G0 X50. Z2.\nG99 G1 Z-20. F0.2\nM30"), [1]);
	assert.deepEqual(lines("G99 G1 Z-20. F0.2\nM99"), [], "the caller can have started it");
	assert.deepEqual(lines("M5\nG99 G1 Z-20. F0.2\nM99"), [1]);
});

test("a feed per minute, such as a bar pull, isn't marked and doesn't hide the cut after it", () => {
	const pull = `${TURNING}M5\nG98 G1 Z-25. F500.\n`;
	assert.deepEqual(lines(`${pull}M30`), []);
	assert.deepEqual(lines(`${pull}G99 G1 Z-30. F0.2\nM30`), [5]);
	assert.ok(cuts(`${pull}M30`).every(row => row.timeSeconds > 0));
});

test("the machine's own starting mode isn't enough: the program has to choose feed per revolution", () => {
	// G94 is no feed mode on this lathe, but it is on the one the program is for.
	assert.deepEqual(lines("G21 G18 G90 G94\nG0 X50. Z2.\nG1 Z-20. F200.\nM30"), []);
	assert.deepEqual(lines("G0 X50. Z2.\nM5\nG1 Z-20. F0.2\nM30"), []);
});

test("rapids, probing and a stop on the move's own block aren't marked", () => {
	assert.deepEqual(lines(`${TURNING}M5\nG0 Z5.\nG31 Z0. F0.1\nM30`), []);
	const sameBlock = `${TURNING}G1 Z-25. M5\nM30`;
	assert.deepEqual(lines(sameBlock), []);
	assert.equal(cuts(sameBlock).at(-1).timeSeconds, 6);
	assert.deepEqual(lines(`${TURNING}G1 Z-25. M5\nX52.\nM30`), [4]);
});

test("threads go by the spindle in any feed mode", () => {
	const stopped = "G0 X50. Z2.\nG97 S1000 M3\nM5\nG98\n";
	assert.deepEqual(lines(`${stopped}G32 Z-20. F1.5\nM30`), [4]);
	for (const id of ["fanuc-lathe-a", "haas-ngc-lathe"]) {
		usePreset(id);
		assert.deepEqual(lines(`${stopped}G92 X48. Z-20. F1.5\nX47.\nM30`), [4], id);
		assert.deepEqual(lines(`${stopped}G90 X48. Z-20. F100.\nM30`), [], `${id}: a turning pass in feed per minute`);
		assert.deepEqual(lines(`${stopped}G99\nG90 X48. Z-20. F0.2\nM30`), [5], id);
	}
});

test("the live tool turns for its own cuts, and the main spindle for turning", () => {
	assert.deepEqual(lines("G0 X50. Z2.\nM5\nM45\nM13 S2000\nG99 G1 X40. F0.1\nM30"), []);
	assert.match(warnings("G0 X50. Z2.\nM45\nM13 S2000\nG99 G1 X40. F0.1\nM5\nG1 X30.\nM30")[0].message, /with the live tool stopped/);
	use({ ...NLX, bindings: { lathe: { "liveTool.stop": { code: 15, letter: "M" } } } });
	assert.deepEqual(lines(`${TURNING}S2000 M13\nG1 Z-10.\nM15\nG1 Z-15.\nM30`), [], "the main spindle still turns");
});

test("a code KAIJU doesn't know beside an S may start another spindle", () => {
	const after = block => lines(`${TURNING}M5\n${block}\nG1 Z-25.\nM30`);
	assert.deepEqual(after("M203 S1000"), []);
	assert.deepEqual(after("G97 S1000 M203"), []);
	for (const block of ["M69", "S1000", "S1000 M8", "S1000 M1"]) assert.deepEqual(after(block), [5], block);
	assert.deepEqual(lines(`${TURNING}M5\nM203 S1000\nG1 Z-25.\nM5\nG1 Z-30.\nM30`), [7], "until the next stop");
	assert.ok(cuts(`${TURNING}M5\nM203 S1000\nG1 Z-25.\nM30`).at(-1).timeSeconds > 0);
});

test("a call that isn't followed may start the spindle, and the next stop still counts", () => {
	assert.deepEqual(lines(`${TURNING}M5\nG65 P789\nG1 Z-25.\nM30`), []);
	assert.deepEqual(lines(`${TURNING}M5\nG1 Z-10.\nG65 P789\nM3\nM5\nG1 Z-25.\nM30`), [4, 8]);
});

test("a mill in feed per revolution is checked too, but not a tap that turns the spindle itself", () => {
	use({ machineMode: "mill" });
	assert.deepEqual(lines("G0 X0. Y0. Z5.\nS1000 M3\nG95 G1 Z-1. F0.1\nT2 M6\nG1 Z-2.\nM30"), [4]);
	const tap = "G0 X0. Y0. Z5.\nM5\nG95\nM29 S500\nG84 Z-10. R2. F1.5\nG80\nM30";
	assert.deepEqual(lines(tap), []);
	assert.ok(cuts(tap).every(row => row.timeSeconds > 0), "and it keeps its time");
	assert.deepEqual(lines(tap.replace("M29 S500", "S500")), [4]);
});

test("loops and jumps don't lose the spindle", () => {
	const loop = "#1=0\nWHILE [#1 LT 2] DO1\nG1 Z[-10.-#1]\n#1=#1+1\nEND1\n";
	assert.deepEqual(lines(`${TURNING}${loop}M5\n${loop}M30`), [11]);
	assert.deepEqual(lines(`${TURNING}M5\nIF [1 EQ 1] GOTO 10\nM3\nN10 G1 Z-25.\nM30`), [6]);
	use({ ...NLX, warnLatheSpindleStopped: true });
	assert.deepEqual(lines(`${TURNING}M5\n#1=0\nWHILE [#1 LT 2] DO1\n#1=#1+1\nEND1\nG98 G1 Z-25. F100.\nM30`, "spindleStopped"), [8], "nor for the machine's own check");
});

test("one move gets one warning when the machine's own check is on as well", () => {
	use({ ...NLX, warnLatheSpindleStopped: true });
	const source = `${TURNING}M5\nG1 Z-25.\nZ-30.\nM30`;
	assert.deepEqual([lines(source, "spindleStopped"), lines(source)], [[4], []]);
	const pull = `${TURNING}M5\nG98 G1 Z-25. F500.\nG99 G1 Z-30. F0.2\nM30`;
	assert.deepEqual([lines(pull, "spindleStopped"), lines(pull)], [[4], [5]]);
});

test("its time is unknown instead of the speed from before the stop", () => {
	const source = `${TURNING}M5\nG1 Z-25.\nG98 G1 Z-30. F100.\nM3\nG99 G1 Z-35. F0.2\nM30`;
	const [before, stopped, perMinute, after] = cuts(source).slice(-4);
	assert.ok(Number.isNaN(stopped.timeSeconds));
	assert.match(stopped.warnings.join(), STOPPED);
	assert.equal(stopped.distance, 20);
	assert.doesNotMatch(String(stopped.rpmUsed), /1000/);
	for (const row of [before, perMinute, after]) {
		assert.ok(row.timeSeconds > 0);
		assert.doesNotMatch(row.warnings.join(), STOPPED);
	}
	const document = makeDocument(source);
	const hover = estimateMotionAtLine(document, 4, { code: 1 }, getAlertOptions(document));
	assert.ok(Number.isNaN(hover.timeSeconds));
	assert.match(hover.warnings.join(), STOPPED);
});

test("a corner on a stopped move has no time either", () => {
	const rows = cuts(`${TURNING}M5\nG1 Z-25. ,R1.\nG1 X60.\nM30`).slice(-3);
	assert.equal(rows.length, 3);
	for (const row of rows) {
		assert.ok(Number.isNaN(row.timeSeconds), row.instruction);
		assert.match(row.warnings.join(), STOPPED);
	}
});

test("a mill's rotary move alone has no time either, in Chronoblade and in Vision", () => {
	use({ machineMode: "mill", rotaryAxes: [{ letter: "A", carries: "table", axis: [1, 0, 0], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 3600 }] });
	const source = stop => `G90 G0 X0. Y10. Z5. A0.\nS1000 M3\nG95\n${stop}\nG1 A90. F0.1\nM30`;
	const read = stop => {
		const document = makeDocument(source(stop)), options = getAlertOptions(document);
		return [analyzeChronobladeRange, analyzeVisionRange].map(analyze => analyze(document, undefined, options).rows.filter(row => row.lineNumber === 5 && row.type === "motion"));
	};
	for (const rows of read("M8")) for (const row of rows) assert.ok(row.timeSeconds > 0);
	const [time, vision] = read("M5");
	assert.deepEqual([time.length, vision.length], [1, 1]);
	for (const row of [...time, ...vision]) {
		assert.ok(Number.isNaN(row.timeSeconds));
		assert.match(row.warnings.join(), STOPPED);
	}
});

test("part of a program without its spindle start is still timed", () => {
	const [cut] = cuts("G0 X50. Z2.\nG97 S1000\nG99 G1 Z-18. F0.2\nM30").slice(-1);
	assert.equal(cut.timeSeconds, 6);
	// Read as written, the line a jump goes to isn't reached from the stop above it.
	const [target] = cuts(`${TURNING}GOTO 10\nM5\nN10 G1 Z-25.\nM30`).slice(-1);
	assert.equal(target.timeSeconds, 6);
});
