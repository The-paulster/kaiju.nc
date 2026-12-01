const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");

const settings = require("../package.json").contributes.configuration
	.find(section => section.properties["kaijuNC.trace.maxExecutionSteps"]).properties["kaijuNC.trace.maxExecutionSteps"];

function camProgram(lineCount) {
	const lines = ["G90 G17 G0 X0. Y0. Z5.", "G1 Z-1. F500."];
	for (let index = 0; index < lineCount; index++) lines.push(`G1 X${index % 50}.${index % 1000} Y${(index % 37) / 10}`);
	lines.push("M30");
	return makeDocument(lines.join("\n"));
}

test("the default step limit covers large CAM programs", () => {
	assert.equal(settings.default, 1000000);
	assert.equal(settings.maximum, 10000000);
	const trace = buildExecutionTrace(camProgram(60000));
	assert.equal(trace.status, "ready");
	assert.equal(trace.steps, 60003);
});

test("a WHILE loop that can never end stops on its second pass with the reason", () => {
	const trace = buildExecutionTrace(makeDocument("#1=0\n#2=0\nWHILE [#1 LT 10] DO1\n#2=#2+1\nEND1\nM30"));
	assert.equal(trace.status, "repeating");
	assert.ok(trace.steps < 10, `stopped after ${trace.steps} steps`);
	assert.equal(trace.problems.length, 1);
	assert.equal(trace.problems[0].lineNumber, 2);
	assert.match(trace.problems[0].message, /can never end: its condition reads #1, which the loop doesn't change/);
});

test("loops that can still end are never flagged as runaways", () => {
	const programs = {
		"exit through GOTO": "#9=1\n#1=0\nWHILE [#9 EQ 1] DO1\n#1=#1+1\nIF [#1 GT 5] GOTO100\nEND1\nN100 #3=#1\nM30",
		"constant condition with an exit": "#1=0\nWHILE [1 EQ 1] DO1\n#1=#1+1\nIF [#1 GE 4] GOTO100\nEND1\nN100 M30",
		"inner loop re-entered by an outer loop": "#1=0\n#3=0\nWHILE [#1 LT 3] DO1\n#2=0\nWHILE [#2 LT 2] DO2\n#2=#2+1\n#3=#3+1\nEND2\n#1=#1+1\nEND1\nM30",
		"ordinary counter": "#1=0\nWHILE [#1 LT 5] DO1\n#1=#1+1\nEND1\nM30"
	};
	for (const [name, source] of Object.entries(programs)) {
		const trace = buildExecutionTrace(makeDocument(source));
		assert.equal(trace.status, "ready", name);
		assert.deepEqual(trace.problems, [], name);
	}
});

test("a loop whose inputs keep changing still stops at the step limit", () => {
	const trace = buildExecutionTrace(makeDocument("#1=0\nWHILE [#1 LT 10] DO1\n#1=#1-1\nEND1\nM30"), { maxExecutionSteps: 500 });
	assert.equal(trace.status, "capped");
	assert.match(trace.problems[0].message, /Stopped after 500 execution steps/);
});

// Generous budget: catches a return to the old per-step re-parsing (several
// times slower), not normal machine-to-machine variation.
test("tracing 100,000 lines of CAM output stays fast", () => {
	const document = camProgram(100000);
	buildExecutionTrace(camProgram(1000));
	const started = process.hrtime.bigint();
	const trace = buildExecutionTrace(document);
	const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
	assert.equal(trace.status, "ready");
	assert.ok(elapsedMs < 2500, `took ${Math.round(elapsedMs)} ms`);
});
