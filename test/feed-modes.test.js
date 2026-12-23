// Feeds that aren't a rate: inverse time (G93) and a thread's lead (G32/G33).
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");

const MILL = { machineMode: "mill", xAxisMode: "radius", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 10000 };
const LATHE = { machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perRev", rapidRate: 10000 };
let documents = 0;
const program = (...lines) => makeDocument(lines.join("\n"), { uri: `feed-modes-${documents++}.nc` });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual}, not ${expected}`);
const times = (lines, options) => {
	const document = program(...lines);
	const rows = motion.analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.type === "motion" && !row.rapid);
	// The hover on a line with a motion code agrees.
	for (const row of rows) {
		const line = row.lineNumber - 1;
		const code = motion.parseWords(document.lineAt(line).text).filter(word => word.letter === "G").map(word => motion.getMotionCodeForGCode(word.value, options)).find(value => value > 0);
		if (code === undefined || row.cycleId) continue;
		const estimate = motion.estimateMotionAtLine(document, line, { code }, options);
		assert.ok(Object.is(estimate.timeSeconds, row.timeSeconds) || Math.abs(estimate.timeSeconds - row.timeSeconds) < 1e-9, `line ${row.lineNumber}: ${estimate.timeSeconds}, not ${row.timeSeconds}`);
	}
	return rows;
};
const modal = (lines, options, key) => motion.getModalStateAtLine(program(...lines), lines.length - 1, options).modalGroups.find(entry => entry.key === key);

test("G93's F is the block's time, however long the move", () => {
	const rows = times(["G90 G0 X0. Y0. Z0.", "G93 G1 X10. F2.", "G1 X1000. F2.", "G2 X1010. Y10. R10. F4.", "G1 A90. Y20. F1."], MILL);
	assert.deepEqual(rows.map(row => row.timeSeconds), [30, 30, 15, 60]);
	assert.deepEqual(rows.map(row => [row.feed, row.feedModeWord]), [[2, "G93"], [2, "G93"], [4, "G93"], [1, "G93"]]);
	const turning = times(["G0 X50. Z0.", "G96 S100", "G93 G1 Z-10. F2.", "G1 X60. C90. F4."], LATHE);
	assert.deepEqual(turning.map(row => row.timeSeconds), [30, 15]);
});

test("G93 needs an F in each block, and no F crosses into or out of it", () => {
	const rows = times(["G90 G0 X0. Y0. Z0.", "G94 G1 X10. F100.", "G93 G1 X20.", "G1 X30. F2.", "X40.", "G94 G1 X50.", "G1 X60. F600."], MILL);
	assert.deepEqual(rows.map(row => row.timeSeconds), [6, NaN, 30, NaN, NaN, 1]);
	assert.match(rows[1].warnings.join(), /G93 needs an F in each block/);
	assert.match(rows[4].warnings.join(), /^Feed is unknown or zero\.$/);
	// A cycle's own moves can't share out the block's time.
	const cycle = times(["G90 G0 X0. Y0. Z5.", "G93 G81 X1. Z-5. R1. F2."], MILL);
	assert.ok(cycle.length && cycle.every(row => Number.isNaN(row.timeSeconds)));
	assert.deepEqual(times(["G90 G0 X0. Y0. Z5.", "G95 S100 G1 X10. F2."], MILL).map(row => row.timeSeconds), [3]);
});

test("Alert marks the moves G93 leaves without a feed, as Chronoblade does", () => {
	const missing = (...lines) => {
		const document = program(...lines);
		const check = motion.createMotionCheck(document, MILL, { feed: true });
		lines.forEach((line, index) => check.visitLine(index, line));
		const untimed = motion.analyzeChronobladeRange(document, undefined, MILL).rows.filter(row => /^Feed is unknown/.test(row.warnings.join())).map(row => row.lineNumber);
		return [check.finish().missingFeeds.map(item => [item.lineNumber + 1, item.inverseTime]), untimed];
	};
	const start = "G90 G0 X0. Y0. Z0.";
	assert.deepEqual(missing(start, "G93 G1 X10. F2.", "X20.", "X30. F3.", "G94 X40.", "X50. F100."), [[[3, "during"], [5, "after"]], [3, 5]]);
	assert.deepEqual(missing(start, "F100.", "G1 X5.", "G93 X10.", "X20."), [[[4, "during"]], [4, 5]], "marked once until an F");
	assert.deepEqual(missing(start, "G93 G1 X10. F2.", "G94", "F100.", "X20."), [[], []]);
	assert.deepEqual(missing(start, "G93 G1 X10. F2.", "G0 X20.", "G94 G1 X30. F100."), [[], []], "a rapid needs none");
	assert.deepEqual(missing(start, "G1 X10."), [[[2, undefined]], [2]], "no G93, no mention of it");
	assert.deepEqual(missing(start, "G93 G1 X10. F2.", "X20. F0."), [[[3, undefined]], [3]], "F0 is its own finding");
});

test("the bar and #4005 read G93 as the machine writes it", () => {
	assert.deepEqual([modal(["G93"], MILL, "feedMode").code, modal(["G93"], MILL, "feedMode").label], ["G93", "Inverse time feed"]);
	assert.equal(modal(["G93", "G94"], MILL, "feedMode").code, "G94");
	const reader = motion.createSystemMacroReader(MILL);
	reader.advance("G93 G1 X1. F2.", new Map(), new Map());
	assert.equal(reader.read("#4005"), 93);
});

test("a thread is a straight feed move at its lead, whatever the feed mode", () => {
	const lathe = times(["G97 S600", "G0 X20. Z5.", "G32 Z-25. F1.5", "G0 X30.", "Z5.", "G98 G1 X20. F100.", "G32 Z-25. F1.5", "G1 X30. F100."], LATHE);
	assert.deepEqual(lathe.map(row => row.instruction), ["G32", "G1", "G32", "G1"]);
	close(lathe[0].timeSeconds, 30 / (1.5 * 600) * 60);
	close(lathe[2].timeSeconds, 2);
	close(lathe[3].timeSeconds, 5 / 100 * 60);
	assert.deepEqual([lathe[0].feedModeWord, lathe[2].feedModeWord, lathe[2].feedMode], ["G99", undefined, "perRev"]);
	const mill = times(["G90 G94 G97 S500 M3", "G0 X0. Y0. Z5.", "G33 Z-20. F2.", "G0 Z5."], MILL);
	close(mill[0].timeSeconds, 25 / 1000 * 60);
	assert.equal(mill[0].instruction, "G33");
});

test("threading is modal and a taper's lead is along its longer axis", () => {
	const document = program("G97 S600", "G0 X20. Z0.", "G32 X24. Z-20. F2.", "Z-40.", "G0 X50.", "X60.");
	const rows = motion.analyzeVisionRange(document, undefined, LATHE).rows.filter(row => row.type === "motion");
	assert.deepEqual(rows.map(row => row.instruction), ["G32", "G32", "G0", "G0"]);
	close(rows[0].distance, Math.hypot(2, 20));
	close(rows[0].timeSeconds, 20 / 1200 * 60);
	close(rows[1].timeSeconds, 1);
	assert.deepEqual([modal(["G32 Z1."], LATHE, "motion").code, modal(["G32 Z1."], LATHE, "motion").label], ["G32", "Thread cutting"]);
	assert.equal(modal(["G32 Z1.", "G1 X1."], LATHE, "motion").code, "G01");
	const reader = motion.createSystemMacroReader(LATHE);
	reader.advance("G32 Z-1. F1.", new Map(), new Map());
	assert.equal(reader.read("#4001"), 32);
});

test("a machine can bind another threading code", () => {
	const dialect = require("../src/MetaGCodeDialect");
	const codes = dialect.compileMachineCodes("fanucIso", { lathe: { [dialect.G_CODE_OPERATIONS.MOTION_THREADING]: { code: 33 } } }, "Threads");
	const options = { ...LATHE, gCodeDialectId: codes.profile.id };
	assert.deepEqual(times(["G97 S600", "G0 X20. Z0.", "G33 Z-20. F1."], options).map(row => row.instruction), ["G33"]);
	assert.equal(motion.getMotionCodeForGCode(32, options), undefined);
});
