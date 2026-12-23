const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", rapidRate: 1000, samples: 360 };
const LATHE = { ...MILL, machineMode: "lathe", xAxisMode: "diameter" };
const HEAD = "G17 G90 G94\nG0 X0 Y0 Z0\n";

function near(actual, expected, message) {
	assert.ok(Math.abs(actual - expected) < 1e-3, `${message || "value"}: ${actual} should be ${expected}`);
}
const rowsOf = (source, options = MILL) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows.filter(row => row.type === "motion");
const reasonsOf = (source, options) => rowsOf(source, options).flatMap(row => row.warnings).filter(text => /isn't applied/.test(text));

function assertContinuous(rows) {
	for (let index = 1; index < rows.length; index++) {
		const before = rows[index - 1].points.at(-1);
		const after = rows[index].points[0];
		for (const axis of ["x", "y", "z"]) near(after[axis] ?? 0, before[axis] ?? 0, `row ${index} starts where the last ended (${axis})`);
	}
}

function assertTangent(rows) {
	const direction = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
	for (let index = 1; index < rows.length; index++) {
		const a = rows[index - 1].points;
		const b = rows[index].points;
		const turn = direction(a.at(-2), a.at(-1)) - direction(b[0], b[1]);
		assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.06, `rows ${index - 1} and ${index} are tangent`);
	}
}

test(",R rounds a corner between two lines, in Vision and Chronoblade", () => {
	const source = `${HEAD}G1 X10. ,R2. F100.\nY10.\nM30`;
	const rows = rowsOf(source);
	assert.deepEqual(rows.map(row => row.motionCode), [1, 3, 1]);
	assert.equal(rows[1].instruction, ",R2.");
	near(rows[0].end.x, 8);
	near(rows[2].start.y, 2);
	near(rows[1].distance, Math.PI);
	assertContinuous(rows);
	assertTangent(rows);
	const report = motion.analyzeChronobladeRange(makeDocument(source), undefined, MILL).rows.filter(row => row.type === "motion");
	assert.deepEqual(report.map(row => row.lineNumber), [3, 3, 4]);
	near(report.reduce((sum, row) => sum + row.timeSeconds, 0), (16 + Math.PI) / 100 * 60);
});

test("a right turn is rounded clockwise and ,C cuts a straight chamfer", () => {
	assert.equal(rowsOf(`${HEAD}G1 X10. ,R2. F100.\nY-10.`)[1].motionCode, 2);
	const rows = rowsOf(`${HEAD}G1 X10. ,C2. F100.\nY10.`);
	assert.equal(rows[1].motionCode, 1);
	near(rows[1].distance, Math.hypot(2, 2));
	assertContinuous(rows);
});

test("consecutive corners share a move, and exactly use it up", () => {
	const square = rowsOf(`${HEAD}G1 X10. ,R2. F100.\nY10. ,R3.\nX0 ,C1.\nY0`);
	near(square.find(row => row.lineNumber === 4).distance, 5);
	assertContinuous(square);
	const used = rowsOf(`${HEAD}G1 X10. ,R5. F100.\nY10. ,R5.\nX0`);
	near(used.find(row => row.lineNumber === 4).distance, 0);
	assert.equal(used.find(row => row.lineNumber === 4).timeSeconds, 0);
	assert.deepEqual(used.flatMap(row => row.warnings), []);
	assertContinuous(used);
	assert.equal(reasonsOf(`${HEAD}G1 X10. ,R6. F100.\nY10. ,R5.\nX0`).length, 1, "the second no longer fits");
});

test(",R rounds corners with arcs on either side", () => {
	for (const source of [
		"G1 X10. ,R1. F100.\nG2 X20. Y0 R5.", "G2 X10. Y0 R5. ,R1. F100.\nG1 X20.", "G3 X10. Y10. J10. ,R1. F100.\nX20. Y20. J10.",
		"G2 X10. Y10. R10. F100. ,R1.\nX20. Y20. R10.", "G1 X10. ,R1. F100.\nG2 X20. Y10. R10."
	]) {
		const rows = rowsOf(HEAD + source);
		assert.equal(rows.length, 3, source);
		assert.equal(rows[1].instruction, ",R1.", source);
		assertContinuous(rows);
		assertTangent(rows);
	}
});

test("incremental moves continue from the programmed corner", () => {
	const rows = rowsOf(`${HEAD}G91 G1 X10. ,R2. F100.\nY10.\nX5.`);
	near(rows.at(-1).end.x, 15);
	near(rows.at(-1).end.y, 10);
});

test("other planes and diameter lathes use physical lengths", () => {
	const yz = rowsOf("G19 G90 G94\nG0 X0 Y0 Z0\nG1 Y10. ,R2. F100.\nZ10.");
	near(yz[1].distance, Math.PI);
	for (const head of ["G18", "(no plane)"]) {
		const lathe = rowsOf(`${head}\nG90 G94\nG0 X20. Z0\nG1 X40. ,R2. F100.\nZ-20.`, LATHE);
		assert.equal(lathe.length, 3, head);
		near(lathe[0].end.x, 36, "X is a diameter");
		near(lathe[2].start.z, -2);
		near(lathe[1].distance, Math.PI);
		assert.equal(lathe[1].motionCode, 3, "an outside corner from face to turn is G3 on a lathe");
	}
});

test("straight-on moves and ,R0 need no corner", () => {
	for (const source of ["G1 X10. ,R2. F100.\nX20.", "G1 X10. ,R0 F100.\nY10."]) {
		assert.equal(rowsOf(HEAD + source).length, 2);
		assert.deepEqual(reasonsOf(HEAD + source), []);
	}
});

test("a corner that can't be applied is drawn sharp and says why", () => {
	for (const [source, why] of [
		["G1 X10. ,R20. F100.\nY10.", /doesn't fit/],
		["G1 X10. ,C11. F100.\nY20.", /doesn't fit/],
		["G1 X10. ,R2. F100.\nG0 Y10.", /next block isn't a G1/],
		["G0 X10. ,R2.\nG1 Y10. F100.", /this block isn't a G1/],
		["G1 X10. ,R2. F100.\nM8\nY10.", /next block isn't a G1/],
		["G1 X10. ,R2. F100.\nY10. Z-1.", /moves Z/],
		["G1 X10. ,R2. F100.\nX0", /doubles back/],
		["G1 X10. ,R2. ,C1. F100.\nY10.", /only one corner/],
		["G1 X10. ,R#5 F100.\nY10.", /couldn't be resolved/],
		["G1 X10. ,R-2. F100.\nY10.", /positive/],
		["G1 X10. ,C1. F100.\nG2 X20. Y0 R5.", /straight moves/],
		["G1 X10. ,R2. F100.\nG55 Y10.", /work offset/],
		["G1 X10. ,R2. F100.", /no move follows/]
	]) {
		const reasons = reasonsOf(HEAD + source);
		assert.equal(reasons.length, 1, source);
		assert.match(reasons[0], why, source);
		assert.ok(!rowsOf(HEAD + source).some(row => /^,[RC]/.test(row.instruction)), source);
	}
});

test("corners follow the trace, and read macros from the block they meet", () => {
	const source = `${HEAD}#1=2.\nG1 X10. ,R#1 F100.\nGOTO10\nG0 X99.\nN10 #2=10.\nG1 Y#2\nM30`;
	const document = makeDocument(source);
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
	const rows = motion.analyzeVisionRange(document, undefined, { ...MILL, executionTrace }).rows.filter(row => row.type === "motion");
	assert.equal(rows.length, 3);
	near(rows[1].distance, Math.PI);
	assertContinuous(rows);
});

test("the hover shows the shortened moves on both sides, also from a cached walk", () => {
	const document = makeDocument(`${HEAD}G1 X10. ,R2. F100.\n\nG1 Y10.\nG1 X0`);
	near(motion.estimateMotionAtLine(document, 2, { code: 1 }, MILL).distance, 8);
	near(motion.estimateMotionAtLine(document, 4, { code: 1 }, MILL).distance, 8);
	near(motion.estimateMotionAtLine(document, 5, { code: 1 }, MILL).distance, 10);
	near(motion.estimateMotionAtLine(document, 4, { code: 1 }, MILL).start.y, 2);
});

// ---- Without the comma, on a lathe -------------------------------------------
const TURN = "G18 G21 G99 G97 S1000 M3\n";
const report = (source, options = LATHE) => motion.analyzeChronobladeRange(makeDocument(source), undefined, options).rows.filter(row => row.type === "motion")
	.map(row => [row.lineNumber, row.instruction.replace(",", ""), row.start, row.end, Number(row.distance.toFixed(6)), Number(row.timeSeconds.toFixed(6))]);

test("C and R without the comma are the same corners on a lathe, whatever the sign", () => {
	const profile = (chamfer, back, round) => `${TURN}G0 X20. Z2.\nG1 Z0. F0.2\nX40. ${chamfer}\nZ-20. ${back}\nX60.\nZ-30. ${round}\nX80.`;
	assert.deepEqual(report(profile("C-1.", "C2.", "R3.")).map(([line, code]) => [line, code]), [[3, "G1"], [4, "G1"], [4, "C-1."], [5, "G1"], [5, "C2."], [6, "G1"], [7, "G1"], [7, "R3."], [8, "G1"]]);
	const unsigned = rows => rows.map(([line, code, ...rest]) => [line, code.replace("-", ""), ...rest]);
	assert.deepEqual(unsigned(report(profile("C-1.", "C2.", "R3."))), unsigned(report(profile(",C1.", ",C2.", ",R3."))));
	assert.deepEqual(report(profile("C1.", "C2.", "R3.")), unsigned(report(profile("C-1.", "C2.", "R3."))));
	assert.deepEqual(reasonsOf(`${TURN}G0 X20. Z0.\nG1 X40. C-1. F0.2\nG0 Z5.`, LATHE), ["C-1. isn't applied: the next block isn't a G1, G2 or G3 move. The sharp corner is drawn and timed."]);
});

test("C turns the C axis in C-axis mode, and where nothing says the part is being turned", () => {
	const last = (source, options) => report(source, options).at(-1);
	const turns = source => assert.match(last(source)[3], /C(?!0\.000)/, source);
	const cuts = source => assert.equal(report(source).filter(row => row[1] === "C-1.").length, 1, source);
	turns("M45\nG98 G0 X50. Z2.\nG1 X20. C5. F100.");
	turns("G98 G0 X50. Z2.\nG1 X1.5 C90. F10.\nG1 Z-.5 C180.");
	turns("G98 G0 X50. Z2. C0.\nG1 X20. C5. F100.");
	turns("G98 G0 X50. Z2.\nG1 C5. F100.\nX40. C3.");
	turns("G98 G0 X50. Z2.\nG1 X20. Z-5. C5. F100.");
	turns("G98 G0 X50. Z2.\nG0 X20. C5.");
	const chamfer = "G0 X20. Z0.\nG1 X40. C-1. F0.2\nZ-20.";
	cuts(`${TURN}${chamfer}`);
	cuts(`M45\nG98 G0 X50. Z2. C0.\nG1 C90. F100.\nM46\n${TURN}${chamfer}`);
	cuts(`G98 G0 X50. Z2. C0.\nG1 C90. F100.\nG99 G96 S200 M3\n${chamfer}`);
	assert.equal(report(`G98 G0 X50. Z2. C0.\n${TURN}${chamfer}`).filter(row => row[1] === "C-1.").length, 0, "C is in use, and G97 can be either");
	assert.equal(rowsOf("G17 G90 G94\nG0 X0. Y0. Z0.\nG1 X40. R2. F100.\nY10.").length, 2, "a mill needs the comma");
});

test("Alert says when a corner without the comma doesn't fit, and Sense times it", () => {
	const check = source => {
		const document = makeDocument(source), run = motion.createMotionCheck(document, LATHE);
		for (let line = 0; line < document.lineCount; line++) run.visitLine(line, document.lineAt(line).text);
		return run.finish().corners.map(corner => [corner.lineNumber, corner.message]);
	};
	assert.deepEqual(check(`${TURN}G0 X20. Z0.\nG1 X40. C-1. F0.2\nZ-20.`), []);
	assert.deepEqual(check(`${TURN}G0 X20. Z0.\nG1 X40. C-5. F0.2\nZ-2.`), [[2, "C-5. isn't applied: it doesn't fit between this move and the next. The control would alarm. The sharp corner is drawn and timed."]]);
	const document = makeDocument(`${TURN}G0 X20. Z0.\nG1 X40. C-1. F0.2\nZ-20.`);
	assert.equal(motion.estimateMotionAtLine(document, 2, { code: 1 }, LATHE).corner.cornerLabel, "C-1.");
});

test("a lathe line by angle, and an I or K chamfer, say that KAIJU doesn't follow them", () => {
	const notes = (block, options) => rowsOf(`${TURN}G0 X40. Z0.\nG1 ${block} F0.1\nX60.`, options || LATHE).flatMap(row => row.warnings).filter(text => /isn't followed/.test(text));
	assert.match(notes("Z-30. A170.")[0], /^A170\. isn't followed: KAIJU doesn't work out a line from its angle/);
	assert.match(notes("Z-30. ,A170.")[0], /^,A170\. isn't followed/);
	assert.match(notes("Z-30. K2.")[0], /^K2\. isn't followed: KAIJU reads a chamfer/);
	assert.deepEqual(notes("G42 Z-30. K2."), [], "a direction for the compensation");
	assert.deepEqual(notes("Z-30."), []);
});
