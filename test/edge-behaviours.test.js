// Behaviours found by mutation testing: each one could be broken without any
// other test failing. All of them were checked against how a control behaves
// before being pinned here.
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { explainNumericExpression } = require("../src/MetaMacroEngine");
const motion = require("../src/MetaMotionEngine");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", samples: 24, rapidRate: 1000 };
const executedLines = source => buildExecutionTrace(makeDocument(source), { includeExecutionEntries: true }).executionEntries.map(entry => entry.lineNumber);
const evaluate = expression => explainNumericExpression(expression, new Map(), new Map());

test("M30, M02 and M2 end the program; M31 doesn't", () => {
	for (const end of ["M30", "M02", "M2"]) assert.deepEqual(executedLines(`G0 X1.\n${end}\nG0 X2.\nG0 X3.`), [0, 1], end);
	assert.deepEqual(executedLines("G0 X1.\nM31\nG0 X2.\nG0 X3."), [0, 1, 2, 3]);
});

test("a WHILE whose first body line jumps out isn't called endless", () => {
	const trace = buildExecutionTrace(makeDocument("#1=0\nWHILE [#1 LT 3] DO1\nGOTO 10\nEND1\nN10 M30"));
	assert.equal(trace.status, "ready");
	assert.ok(!(trace.problems || []).some(problem => /can never end/.test(problem.message || problem)));
});

test("ACOS, ASIN and SQRT outside their domain are errors, not values", () => {
	for (const expression of ["ACOS[1.5]", "ASIN[1.5]", "ACOS[-1.000001]", "SQRT[-4]"]) {
		assert.equal(evaluate(expression).error && evaluate(expression).error.code, "domain", expression);
	}
	assert.equal(evaluate("ACOS[1]").value, 0, "the edge of the domain is fine");
	assert.equal(evaluate("ASIN[-1]").value, 270, "FANUC's default range is 270 to 90");
});

test("unbalanced brackets are syntax errors", () => {
	for (const expression of ["[1+2", "1+2]", "[1+2]]", "[[1+2]"]) assert.equal(evaluate(expression).error && evaluate(expression).error.code, "syntax", expression);
	assert.equal(evaluate("[[1+2]*3]").value, 9);
});

test("G2 is clockwise and G3 counter-clockwise in the hover", () => {
	const document = makeDocument("G17 G90 G0 X0 Y0 Z0\nG2 X10. Y0 R5. F100.\nG3 X0 Y0 R5.\nM30");
	assert.equal(motion.estimateMotionAtLine(document, 1, { code: 2 }, MILL).geometry.direction, "CW");
	assert.equal(motion.estimateMotionAtLine(document, 2, { code: 3 }, MILL).geometry.direction, "CCW");
});

test("the last move before a tool change still belongs to the old tool", () => {
	const rows = motion.analyzeVisionRange(makeDocument("T1 M6\nG0 X0 Y0 Z0\nG1 X1. F100.\nT2 M6\nG1 X2.\nM30"), undefined, MILL).rows;
	assert.deepEqual(rows.filter(row => row.type === "motion").map(row => [row.lineNumber, row.tool]), [[3, "T1"], [5, "T2"]]);
});

test("G10 L2 P5 writes G58", () => {
	const rows = motion.analyzeVisionRange(makeDocument("G90 G54 G0 X0 Y0 Z0\nG10 L2 P5 X100.\nG58 G0 X10.\nM30"), undefined, { ...MILL, referenceFrame: "G53" }).rows;
	assert.ok(rows.some(row => row.markerKind === "workOffset" && /writes G58/.test(row.instruction)));
	assert.equal(rows.find(row => row.type === "motion").coordinateSystem, "G58");
});
