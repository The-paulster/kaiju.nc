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
		"exit through a flag": "#1=0\n#2=0\nWHILE [#1 EQ 0] DO1\n#2=#2+1\nIF [#2 GE 5] THEN #1=1\nEND1\nM30",
		"flag with a name": "(#1 = DONE)\n#done=0\n#2=0\nWHILE [#done EQ 0] DO1\n#2=#2+1\nIF [#2 GE 5] THEN\n#done=1\nENDIF\nEND1\nM30",
		"flag set through another macro": "#1=0\n#2=0\n#3=1\nWHILE [#1 EQ 0] DO1\n#2=#2+1\nIF [#2 GE 5] THEN #[#3]=1\nEND1\nM30",
		"counter in an inner loop that is skipped at first": "#1=0\n#2=0\nWHILE [#1 LT 2] DO1\n#2=#2+1\n#3=1\nWHILE [#3 LT #2] DO2\n#1=#1+1\n#3=#3+1\nEND2\nEND1\nM30",
		"flag set by a modal call": "#100=0\n#101=0\nG66 P9\nWHILE [#100 EQ 0] DO1\nG0 X1.\nEND1\nG67\nM30\nO9\n#101=#101+1\nIF [#101 GE 4] THEN #100=1\nM99",
		"position that moves later": "G90 G0 X0.\n#2=0\nWHILE [#5001 LT 5.] DO1\n#2=#2+1\nIF [#2 GE 4] THEN G0 X9.\nEND1\nM30",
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

test("reaching ELSE from the branch above it and from a false IF are different states", () => {
	const programs = {
		"after an ENDIF": "#1=0\nN10 IF[#1 LT 3]THEN\n#1=#1+1\nIF[#1 EQ 9]THEN\nG0 X1.\nENDIF\nELSE\nGOTO 20\nENDIF\nGOTO 10\nN20 G0 X100.\nM30",
		"after a call": "#1=0\nWHILE[#1 LT 4]DO1\nIF[#1 LT 3]THEN\n#1=#1+1\nM98 P2\nELSE\n#1=4\nENDIF\nEND1\nG0 X100.\nM30\nO2\nG0 X1.\nM99"
	};
	for (const [name, source] of Object.entries(programs)) {
		const trace = buildExecutionTrace(makeDocument(source));
		assert.deepEqual([trace.status, trace.problems], ["ready", []], name);
	}
	// Blocks left open by a GOTO don't make every pass look new.
	for (const source of ["N10\nWHILE[1 EQ 1]DO1\nG0 X1.\nGOTO 10\nEND1\nM30", "#1=1\nN10\nIF[#1 EQ 1]THEN\nG0 X1.\nGOTO 10\nENDIF\nM30"]) {
		const trace = buildExecutionTrace(makeDocument(source));
		assert.equal(trace.status, "repeating", source);
		assert.ok(trace.steps < 20, `stopped after ${trace.steps} steps`);
	}
});

test("a long loop doesn't keep every macro's value for each pass", () => {
	require("node:v8").setFlagsFromString("--expose-gc");
	const collect = require("node:vm").runInNewContext("gc");
	const header = Array.from({ length: 200 }, (_, index) => `#${500 + index}=${index}.125`).join("\n");
	const heap = [];
	let steps = 0;
	const trace = buildExecutionTrace(makeDocument(`${header}\n#1=10\nWHILE[#1 LT 20]DO1\n#1=#1-1\nEND1\nM30`), {
		maxExecutionSteps: 40000,
		visitLine() {
			if (++steps % 19000) return;
			collect();
			heap.push(process.memoryUsage().heapUsed);
		}
	});
	assert.equal(trace.status, "capped");
	const megabytes = (heap[1] - heap[0]) / 1e6;
	assert.ok(megabytes < 8, `6,300 passes took ${megabytes.toFixed(1)} MB`);
});
