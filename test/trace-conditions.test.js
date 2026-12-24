const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildExecutionTrace, readProgramFlow } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");

function run(source) {
	const trace = buildExecutionTrace(makeDocument(source), { includeExecutionEntries: true, includeDecompositionData: true });
	const values = {};
	for (const entry of trace.executionEntries) {
		for (const assignment of entry.assignments || []) values[assignment.resolvedMacro] = assignment.resolvedValue;
	}
	return { trace, values, lines: trace.executionEntries.map(entry => entry.lineNumber) };
}

test("an operator written against the function after it is read, in conditions and in maths", () => {
	const cases = [
		["[#1LTABS[#2]]", true], ["[#1GTABS[#2]]", false], ["[#1EQ1ANDABS[#2]EQ2]", true], ["[#1EQ2ORFIX[2.7]EQ2]", true],
		["[ABS[#2]GEROUND[1.6]]", true], ["[#1 LTSQRT[9]]", true], ["[[#1+1]EQABS[#2]]", true], ["[#1NERND[1.]]", false]
	];
	for (const [condition, expected] of cases) {
		const { values, trace } = run(`#1=1\n#2=-2\nIF${condition}THEN #9=1\nM30`);
		assert.equal(values["#9"] === 1, expected, condition);
		assert.deepEqual(trace.problems, [], `${condition} has no problems`);
	}
	assert.equal(run("#1=7MODFIX[4.2]\nM30").values["#1"], 3);
	// Letters that aren't an operator and a function stay one name, and are still refused.
	assert.equal(run("#1=1\nIF[#1LTABC[2]]THEN #9=1\nM30").values["#9"], undefined);
});

test("OR, XOR and AND conditions are evaluated, with or without inner brackets", () => {
	const cases = [
		["[#1 EQ 1 OR #2 EQ 1]", true], ["[[#1 EQ 2] OR [#2 EQ 2]]", true], ["[#1 EQ 2 OR #2 EQ 3]", false],
		["[#1 EQ 1 XOR #2 EQ 2]", false], ["[#1 EQ 1 XOR #2 EQ 3]", true],
		["[[#1 EQ 1] AND [#2 EQ 2]]", true], ["[#1 EQ 1 AND #2 EQ 3]", false],
		["[#1 EQ 1 AND [#2 EQ 3 OR #2 EQ 2]]", true], ["[#1 EQ 2 OR #1 EQ 1 AND #2 EQ 2]", true],
		["[[#1 + 1] EQ 2]", true], ["[#1 GE 1]", true], ["[#1 GT 1]", false], ["[#1 LE 1]", true],
		["[#1 LT 1]", false], ["[#1 NE 2]", true]
	];
	for (const [condition, expected] of cases) {
		const { values, trace } = run(`#1=1\n#2=2\nIF ${condition} THEN #9=1\nM30`);
		assert.equal(values["#9"] === 1, expected, condition);
		assert.deepEqual(trace.problems, [], `${condition} has no problems`);
	}
});

test("compact FANUC spellings without spaces are understood", () => {
	assert.equal(run("#1=1\nIF[#1EQ1]THEN#2=5\nM30").values["#2"], 5);
	assert.deepEqual(run("#1=1\nIF[#1EQ1]GOTO10\n#2=7\nN10M30").lines, [0, 1, 3]);
	assert.equal(run("#1=0\nWHILE[#1LT3]DO1\n#1=#1+1\nEND1\nM30").values["#1"], 3);
	assert.equal(run("#1=0\nN5WHILE[#1LT3]DO1\n#1=#1+1\nN6END1\nM30").values["#1"], 3);
	assert.equal(run("#1=1\nN10IF[#1EQ1OR#1EQ2]THEN#2=5\nM30").values["#2"], 5);
	assert.equal(run("#1=1\nIF[[#1+1]GE2AND#1LT5]THEN#2=5\nM30").values["#2"], 5);
});

test("macro aliases containing keyword letters are not split", () => {
	const source = `(#100 MODIFY {1})
(#101 LEGEND1 {2})
IF [#MODIFY EQ 1] THEN #102=#LEGEND1
M30`;
	const { values, trace } = run(source);
	assert.equal(values["#102"], 2);
	assert.deepEqual(trace.problems, []);
});

test("a condition that can't be evaluated is reported, not silently false", () => {
	const { trace, values } = run("#1=1\nIF [#1 EQ 1 EQ 1] THEN #9=1\nIF [SQRT[-1] GT 0] THEN #9=2\nM30");
	assert.equal(values["#9"], undefined);
	assert.equal(trace.problems.length, 2);
	assert.match(trace.problems[0].message, /more than one comparison/);
	assert.match(trace.problems[1].message, /SQRT is undefined for -1/);
});

test("division by zero stops execution like a control alarm", async () => {
	const source = "#1=0\n#2=10/#1\nG0 X#2\nM30";
	const { trace, lines } = run(source);
	assert.equal(trace.status, "terminal");
	assert.deepEqual(lines, [0, 1]);
	assert.match(trace.problems[0].message, /Division by zero in 10\/#1/);
	const decomposition = await decomposeDocument(makeDocument(source), { promptForUnknownMacros: false });
	assert.match(decomposition.text, /Division by zero alarm, stopped execution/);
});

test("a value that can't be evaluated leaves the macro empty instead of zero", async () => {
	const source = "#2=SQRT[-4]\n#3=#2+1\nM30";
	const { trace, values } = run(source);
	assert.ok(Number.isNaN(values["#2"]));
	assert.equal(trace.status, "assumed", "later reads of the empty macro are flagged as assumptions");
	assert.match(trace.problems[0].message, /Couldn't evaluate SQRT\[-4\].*left without a value/);
	const decomposition = await decomposeDocument(makeDocument(source), { promptForUnknownMacros: false });
	assert.match(decomposition.text, /#2 = <no value>/);
});

test("#0 is empty, reads as zero, and is never an assumed input", () => {
	const { trace, values } = run("#1=5\n#1=#0\n#3=#1+2\nIF [#4 EQ #0] THEN #5=1\nM30");
	assert.equal(values["#1"], null);
	assert.equal(values["#3"], 2);
	assert.equal(values["#5"], 1);
	assert.ok(!trace.assumptions.has("#0"));
});

test("M30 and M02 end the run however they are spaced, and a macro named after them doesn't", () => {
	for (const end of ["N40 M30", "N40M30", "M5M30", "G28Z0M30", "X#1M30", "N40M2", "/2M02", "M30G91"]) {
		const { trace, lines } = run(`#1=1\n${end}\nN900 #3000=1(BAD DEPTH)`);
		assert.deepEqual([trace.status, lines], ["ready", [0, 1]], end);
	}
	for (const other of ["M20", "M300", "M2.5", "M30.1", "N30G0X1.", "#PART2M30=5"]) {
		assert.deepEqual(run(`${other}\nG0 X2.\nM30`).lines, [0, 1, 2], other);
	}
	assert.deepEqual(run("(#100 = M30 THREAD DEPTH)\n#m30_thread_depth=20.\nG1 Z-#m30_thread_depth F100.\nG0 Z5.\nM30").lines, [0, 1, 2, 3, 4]);
	assert.deepEqual(readProgramFlow(makeDocument("(#100 = M2 DEPTH)\n#m2_depth=4.\nN30M30")).ends, [{ lineNumber: 2, kind: "programEnd" }]);
	// A way out of a loop as well.
	assert.equal(run("#1=0\n#2=0\nWHILE[#1 EQ 0]DO1\n#2=#2+1\nIF[#2 GE 3]THEN X1.M30\nEND1").trace.status, "ready");
});

test("a branch left by a GOTO doesn't decide what ELSE does on the next pass", () => {
	const { trace, lines } = run("#1=0\nN10 #1=#1+1\nIF[#1 EQ 1]THEN\nG0 X5.\nGOTO 10\nELSE\nG1 X50. F200.\nENDIF\nM30");
	assert.deepEqual([trace.status, lines], ["ready", [0, 1, 2, 3, 4, 1, 2, 5, 6, 7, 8]]);
	const loop = run("#1=0\nWHILE[#1 LT 3]DO1\n#1=#1+1\nIF[#1 EQ 1]THEN\nGOTO 50\nELSE\nG1 X#1 F200.\nENDIF\nN50 G0 Z#1\nEND1\nM30");
	assert.equal(loop.lines.filter(line => line === 6).length, 2, "passes 2 and 3 run the ELSE body");
});
