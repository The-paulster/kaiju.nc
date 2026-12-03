const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");

function run(source) {
	const trace = buildExecutionTrace(makeDocument(source), { includeExecutionEntries: true, includeDecompositionData: true });
	const values = {};
	for (const entry of trace.executionEntries) {
		for (const assignment of entry.assignments || []) values[assignment.resolvedMacro] = assignment.resolvedValue;
	}
	return { trace, values, lines: trace.executionEntries.map(entry => entry.lineNumber) };
}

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
