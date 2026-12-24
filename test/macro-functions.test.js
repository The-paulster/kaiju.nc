const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const {
	evaluateNumericExpression,
	explainNumericExpression,
	describeNumericExpressionError,
	applyMachineMacroRules
} = require("../src/MetaMacroEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");

// Reference values follow FANUC Custom Macro B behaviour as documented in the
// FANUC operator's manuals (B-64604EN / B-64484EN, custom macro chapter).
// They are written from the documented rules, never from current output.
const macros = new Map([["#1", 1.2], ["#2", -1.2], ["#3", -3], ["#4", 0], ["#5", 1], ["#6", -1]]);

function close(actual, expected, label) {
	assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);
}

test("FIX, FUP and ROUND follow FANUC's rules for negative values", () => {
	const cases = [
		["FIX[#1]", 1], ["FIX[#2]", -1], ["FIX[1.999]", 1], ["FIX[-0.5]", 0],
		["FUP[#1]", 2], ["FUP[#2]", -2], ["FUP[2]", 2], ["FUP[-2]", -2],
		["ROUND[1.5]", 2], ["ROUND[-1.5]", -2], ["ROUND[-2.5]", -3], ["ROUND[2.4]", 2], ["ROUND[-2.4]", -2]
	];
	for (const [expression, expected] of cases) close(evaluateNumericExpression(expression, macros), expected, expression);
	assert.ok(Object.is(evaluateNumericExpression("FIX[-0.5]", macros), 0), "no negative zero");
});

test("SQRT, ASIN and ACOS allow for steps that add up just past the edge", () => {
	const stepped = new Map([["#1", 0.3], ["#2", 0.1 + 0.1 + 0.1]]);
	for (const [expression, expected] of [["SQRT[#1*#1-#2*#2]", 0], ["ACOS[#2/#1]", 0], ["ASIN[#2/#1]", 90], ["ACOS[1+0.000000000004]", 0]]) {
		assert.equal(evaluateNumericExpression(expression, stepped), expected, expression);
	}
	// A radius of 400 in steps of 0.05.
	let x = 0;
	for (let step = 0; step < 8000; step++) x += 0.05;
	assert.ok(x > 400);
	assert.equal(evaluateNumericExpression("SQRT[400*400-#1*#1]", new Map([["#1", x]])), 0);
	for (const expression of ["SQRT[-0.00001]", "ACOS[1.000001]"]) assert.equal(explainNumericExpression(expression, stepped).error?.code, "domain", expression);
	const trace = buildExecutionTrace(makeDocument("#1=0.3\n#2=0\nWHILE[#2 LE #1]DO1\n#3=SQRT[#1*#1-#2*#2]\nG90 G0 X#2 Z#3\n#2=#2+0.1\nEND1\nM30"), { includeExecutionEntries: true });
	assert.deepEqual([trace.problems, trace.executionEntries.filter(entry => entry.lineNumber === 4).at(-1).macroValues["#3"]], [[], 0]);
});

test("ATAN with two arguments returns the quadrant-correct angle from 0 to 360", () => {
	const cases = [
		["ATAN[1]/[1]", 45], ["ATAN[1]/[-1]", 135], ["ATAN[-1]/[-1]", 225], ["ATAN[-1]/[1]", 315],
		["ATAN[1,-1]", 135], ["ATAN[-1,-1]", 225], ["ATAN[#5]/[#6]", 135], ["ATAN[0]/[-1]", 180],
		["ATAN[1]", 45], ["ATAN[-1]", -45]
	];
	for (const [expression, expected] of cases) close(evaluateNumericExpression(expression, macros), expected, expression);
	// Only a bracketed divisor is the two-argument form; a plain divisor divides.
	close(evaluateNumericExpression("ATAN[#5]/#6", macros), -45, "ATAN[#5]/#6");
	close(evaluateNumericExpression("ATAN[1]/[1]+1", macros), 46, "two-argument ATAN inside a sum");
});

test("ASIN and two-argument ATAN follow the machine's NAT setting; ACOS and one-argument ATAN don't change", () => {
	// [expression, NAT off (FANUC default), NAT on]
	const cases = [
		["ASIN[-0.5]", 330, -30], ["ASIN[-1]", 270, -90], ["ASIN[0.5]", 30, 30], ["ASIN[1]", 90, 90], ["ASIN[0]", 0, 0],
		["ATAN[-1]/[-1]", 225, -135], ["ATAN[-1,1]", 315, -45], ["ATAN[1]/[-1]", 135, 135], ["ATAN[0]/[-1]", 180, 180],
		["ACOS[-0.5]", 120, 120], ["ACOS[0.5]", 60, 60], ["ATAN[-1]", -45, -45]
	];
	const signed = applyMachineMacroRules(new Map(macros), { signedAngles: true });
	for (const [expression, natOff, natOn] of cases) {
		close(evaluateNumericExpression(expression, macros), natOff, `${expression}, NAT off`);
		close(evaluateNumericExpression(expression, signed), natOn, `${expression}, NAT on`);
	}
});

test("ATAN[0]/[0] is an alarm, not 0", () => {
	for (const values of [macros, applyMachineMacroRules(new Map(macros), { signedAngles: true })]) {
		for (const expression of ["ATAN[0]/[0]", "ATAN[0,0]", "ATAN[#4]/[#4]"]) {
			const result = explainNumericExpression(expression, values);
			assert.ok(Number.isNaN(result.value), expression);
			assert.equal(result.error?.code, "domain", expression);
			assert.match(describeNumericExpressionError(result.error), /ATAN\[0\]\/\[0\] has no angle/);
		}
	}
});

test("trigonometry is in degrees and the other functions match their definitions", () => {
	const cases = [
		["SIN[30]", 0.5], ["COS[60]", 0.5], ["TAN[45]", 1], ["ASIN[0.5]", 30], ["ACOS[0.5]", 60],
		["SQRT[16]", 4], ["ABS[#3]", 3], ["LN[1]", 0], ["EXP[0]", 1], ["POW[2,10]", 1024], ["POW[9,0.5]", 3]
	];
	for (const [expression, expected] of cases) close(evaluateNumericExpression(expression, macros), expected, expression);
});

test("precedence: functions, then * / AND MOD, then + - OR XOR", () => {
	const cases = [
		["2+3*4", 14], ["[2+3]*4", 20], ["10-4-3", 3], ["24/4/3", 2], ["7 MOD 3", 1], ["1MOD2", 1],
		["6 AND 3", 2], ["5 OR 2", 7], ["5 XOR 1", 4], ["1 OR 2 AND 3", 3], ["-#3", 3], ["2*-#3", 6],
		["-[-3]", 3], [".5+.5", 1], ["1.+1.", 2], ["[[1+2]*3]", 9], ["[1]+[2]", 3], ["#0+5", 5]
	];
	for (const [expression, expected] of cases) close(evaluateNumericExpression(expression, macros), expected, expression);
});

test("expressions the control can't evaluate say why instead of guessing", () => {
	const cases = [
		["10/#4", "divideByZero"], ["5 MOD 0", "divideByZero"], ["SQRT[-4]", "domain"], ["LN[0]", "domain"],
		["ASIN[2]", "domain"], ["BIN[5]", "unsupportedFunction"], ["FOO[1]", "unknownName"],
		["1.5 AND 1", "nonInteger"], ["#99+1", "vacant"], ["2**3", "syntax"], ["1,2", "syntax"],
		["[1+2", "syntax"], ["1+2]", "syntax"], ["SIN 30", "syntax"], ["POW[2]", "syntax"]
	];
	for (const [expression, code] of cases) {
		const result = explainNumericExpression(expression, macros);
		assert.ok(Number.isNaN(result.value), `${expression} should not produce a value`);
		assert.equal(result.error?.code, code, expression);
		assert.ok(describeNumericExpressionError(result.error).length > 10, `${expression} has a readable reason`);
	}
	assert.match(describeNumericExpressionError({ code: "divideByZero" }), /alarm/);
});

test("macro reads are reported even when the expression fails", () => {
	const reads = [];
	evaluateNumericExpression("#4 + 10/#4 + #7", macros, new Map(), macro => reads.push(macro));
	assert.deepEqual(reads, ["#4", "#4", "#7"]);
});

test("MOD rounds both numbers first, and the short function names work", () => {
	const value = text => evaluateNumericExpression(text, new Map(), new Map());
	for (const [text, expected] of [["7.6 MOD 3", 2], ["7.4 MOD 3", 1], ["10 MOD 2.6", 1], ["-7.6 MOD 3", -2], ["8 MOD -3", 2], ["27 MOD 20", 7],
		["SQR[16]", 4], ["RND[2.5]", 3], ["ATN[1]/[-1]", 135], ["ATN[1,1]", 45], ["ATN[1]", 45]]) assert.ok(Math.abs(value(text) - expected) < 1e-9, `${text} = ${value(text)}`);
	assert.equal(explainNumericExpression("5 MOD 0.4", new Map(), new Map()).error.code, "divideByZero");
	assert.equal(explainNumericExpression("PRM[1601]", new Map(), new Map()).error.code, "unsupportedFunction");
	assert.equal(explainNumericExpression("SQRE[4]", new Map(), new Map()).error.code, "unknownName");
});
