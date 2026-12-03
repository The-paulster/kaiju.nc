const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument } = require("./helpers");
const { buildExecutionTrace, buildConditionalStructures } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { analyzeChronobladeRange, analyzeVisionRange } = require("../src/MetaMotionEngine");

const LOOP_PROGRAM = `(#100 counter {0})
#101=2
WHILE [#100 LT #101 AND #101 EQ 2] DO1
#100=#100+1
G1 X#100
END1
IF [#100 LT 0] THEN #3000=1
M30`;

test("explicit traces and Decomposition use the general step limit and keep completed lines", async () => {
	const keys = [
		"kaijuNC.trace.maxExecutionSteps",
		"kaijuNC.decomposition.maxExecutionSteps",
		"kaijuNC.decomposition.maxOutputLines"
	];
	const previous = keys.map(key => [key, configurationValues.has(key), configurationValues.get(key)]);
	const document = makeDocument(Array.from({ length: 10 }, (_, index) => `G01 X${index}`).join("\n"));
	try {
		configurationValues.set(keys[0], 4);
		configurationValues.set(keys[1], 2);
		configurationValues.set(keys[2], 1);
		const capped = buildExecutionTrace(document, { includeExecutionEntries: true });
		assert.equal(capped.status, "capped");
		assert.equal(capped.executionEntries.length, 4);
		const partial = await decomposeDocument(document, { promptForUnknownMacros: false });
		assert.equal(partial.decompositionLines.length, 4);
		assert.match(partial.warnings.join("\n"), /Stopped after 4 execution steps/);
		assert.doesNotMatch(partial.warnings.join("\n"), /output lines/);

		configurationValues.set(keys[0], 20);
		const complete = buildExecutionTrace(document, { includeExecutionEntries: true });
		assert.equal(complete.status, "ready");
		assert.equal(complete.executionEntries.length, 10);
		const fullOutput = await decomposeDocument(document, { promptForUnknownMacros: false });
		assert.equal(fullOutput.decompositionLines.length, 10);
		assert.doesNotMatch(fullOutput.warnings.join("\n"), /output lines/);
	} finally {
		for (const [key, hadValue, value] of previous) {
			if (hadValue) configurationValues.set(key, value);
			else configurationValues.delete(key);
		}
	}
});

test("Trace is the authoritative loop and conditional execution stream", () => {
	const trace = buildExecutionTrace(makeDocument(LOOP_PROGRAM), { includeDecompositionData: true });
	assert.equal(trace.status, "ready");
	assert.equal(trace.executionEntries.filter(entry => entry.lineNumber === 4).length, 2);
	const falseAlarm = trace.executionEntries.find(entry => entry.lineNumber === 6);
	assert.equal(falseAlarm.control.kind, "ifThen");
	assert.equal(falseAlarm.control.taken, false);
	assert.equal(trace.stopReason, "complete");
});

test("Decomposition formats the shared Trace occurrences", async () => {
	const result = await decomposeDocument(makeDocument(LOOP_PROGRAM), { promptForUnknownMacros: false });
	assert.equal((result.text.match(/G01 X/g) || []).length, 2);
	assert.match(result.text, /#100=2, #101=2; 2 LT 2 AND 2 EQ 2; FALSE; DO1/);
	assert.doesNotMatch(result.text, /#3000 alarm, stopped execution/);
});

test("a shared drilling block returns to each current macro GOTO target", async () => {
	const document = makeDocument(`G90 G94
G00 X150 Y150 Z2
#198=111
GOTO118
N0111
G00 X150 Y-150
#198=112
GOTO N118
N112
G00 X-150 Y-150
#198=113
GOTO 118
N113
G00 X-150 Y150
#198=114
GOTO 118
N114
GOTO 120
N118
G01 Z-5 F100
G00 Z2
GOTO #198
N120
M30`);
	const trace = buildExecutionTrace(document, { includeDecompositionData: true });
	const returns = trace.executionEntries.filter(entry => entry.sourceLine === "GOTO #198");
	assert.equal(trace.status, "ready");
	assert.deepEqual(trace.problems, []);
	assert.deepEqual(returns.map(entry => entry.control.target), ["111", "112", "113", "114"]);
	assert.deepEqual(returns.map(entry => trace.executionEntries[entry.executionIndex + 1].sourceLine),
		["N0111", "N112", "N113", "N114"]);
	assert.ok(returns.every(entry => entry.effectiveCodeLine === ""));

	const result = await decomposeDocument(document, { executionTrace: trace, promptForUnknownMacros: false });
	assert.equal(result.decompositionLines.filter(entry => entry.sourceLineNumber === 19).length, 4);
	assert.deepEqual([...result.text.matchAll(/\/flow L22: GOTO (\d+)/g)].map(match => match[1]),
		["111", "112", "113", "114"]);

	const options = {
		executionTrace: trace,
		machineMode: "mill",
		gCodeDialectId: "fanucIso",
		defaultFeedMode: "perMinute",
		xAxisMode: "radius"
	};
	for (const analyze of [analyzeVisionRange, analyzeChronobladeRange]) {
		const report = analyze(document, undefined, options);
		assert.equal(report.rows.filter(row => row.type === "motion" && row.lineNumber === 20).length, 4);
	}
});

test("conditional GOTO only evaluates the computed target when taken", () => {
	const document = makeDocument(`#100=101
#101=198
#destination=2
IF [1 EQ 0] GOTO #197
N110 /1 IF [1 EQ 1] GOTO [#[#100] + #destination]; (GOTO 300)
G00 X999
N0200 G00 X20
M30`);
	const trace = buildExecutionTrace(document, { includeDecompositionData: true });
	const conditions = trace.executionEntries.filter(entry => entry.control?.kind === "ifGoto");
	assert.deepEqual(conditions.map(entry => [entry.control.taken, entry.control.body]),
		[[false, "GOTO #197"], [true, "GOTO 200"]]);
	assert.deepEqual([...trace.assumptions], []);
	assert.deepEqual(trace.problems, []);
	assert.equal(trace.executionEntries[5].sourceLine, "N0200 G00 X20");
});

test("invalid or missing GOTO targets stop at the branch, when taken", () => {
	for (const [target, message] of [
		["#198", /non-negative whole sequence number/],
		["#[1.5]", /non-negative whole sequence number/],
		["[500 - 1]", /Could not find target N499/],
		[" 999", /Could not find target N999/],
		[" N999", /Could not find target N999/]
	]) {
		const document = makeDocument(`#198=111.5\nGOTO${target}\nG00 X999\nN111\nM30`);
		const trace = buildExecutionTrace(document, { includeDecompositionData: true });
		assert.equal(trace.status, "error");
		assert.equal(trace.executionEntries.at(-1).lineNumber, 1);
		assert.equal(trace.problems.length, 1);
		assert.equal(trace.problems[0].lineNumber, 1);
		assert.match(trace.problems[0].message, message);
		assert.equal(trace.problems[0].kind, "blockedGoto");
	}
	assert.equal(buildExecutionTrace(makeDocument("#1=0\nIF[#1EQ1]GOTO999\nM30")).status, "ready");
	assert.equal(buildExecutionTrace(makeDocument("#1=1\nIF[#1EQ1]GOTO999\nM30")).stopLine, 1);
});

test("a computed GOTO records a missing input and accepts an explicit value", () => {
	const document = makeDocument("GOTO #198\nG00 X999\nN111\nM30");
	const passive = buildExecutionTrace(document);
	assert.deepEqual([...passive.assumptions.get("#198")], [0]);
	assert.equal(passive.status, "error");
	const resolved = buildExecutionTrace(document, {
		includeExecutionEntries: true,
		initialMacroValues: { "#198": 111 }
	});
	assert.equal(resolved.status, "ready");
	assert.deepEqual(resolved.executionEntries.map(entry => entry.sourceLine), ["GOTO #198", "N111", "M30"]);
});

test("Trace executes only selected nested IF THEN / ELSE / ENDIF branches", () => {
	const document = makeDocument(`#100=1
IF [#100 EQ 1] THEN
G0 X10
IF [#100 EQ 2] THEN
G0 X20
ELSE
G0 X30
ENDIF
ELSE
G0 X40
ENDIF
IF [#100 EQ 0] THEN G0 X50 ELSE G0 X60
M30`);
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true, includeDecompositionData: true });
	const executed = trace.executionEntries.map(entry => entry.effectiveCodeLine).filter(Boolean);

	assert.deepEqual(executed, ["#100=1", "G0 X10", "G0 X30", "G0 X60", "M30"]);
	assert.equal(trace.executionEntries.some(entry => entry.effectiveCodeLine === "G0 X20"), false);
	assert.equal(trace.executionEntries.some(entry => entry.effectiveCodeLine === "G0 X40"), false);
	assert.equal(trace.stopReason, "complete");
});

test("Trace exposes only the selected inline conditional action to motion analysis", () => {
	const document = makeDocument(`G0 X0
IF [#100 EQ 0] THEN G1 X10 F100 ELSE G1 X20 F100
M30`);
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true });
	const result = analyzeChronobladeRange(document, undefined, {
		executionTrace: trace,
		machineMode: "mill",
		gCodeDialectId: "fanucIso",
		defaultFeedMode: "perMinute",
		xAxisMode: "radius"
	});
	const cuttingRow = result.rows.find(row => row.type === "motion");

	assert.equal(trace.executionEntries.find(entry => entry.lineNumber === 1).effectiveCodeLine, "G1 X10 F100");
	assert.equal(cuttingRow.end, "X10.000");
});

test("Decomposition prints the selected inline conditional action", async () => {
	const result = await decomposeDocument(makeDocument(`IF [#100 EQ 0] THEN G0 X10 ELSE G0 X20
M30`), { promptForUnknownMacros: false });

	assert.match(result.text, /G00 X10/);
	assert.doesNotMatch(result.text, /G00 X20/);
});

test("Structured conditional matching reports invalid block markers", () => {
	const structures = buildConditionalStructures(makeDocument(`ELSE
IF [#100 EQ 1] THEN
ELSE
ELSE
ENDIF
ENDIF
IF [#100 EQ 1] THEN`));

	assert.deepEqual(structures.problems.map(problem => problem.message), [
		"ELSE has no matching IF THEN before it.",
		"IF THEN block already has an ELSE.",
		"ENDIF has no matching IF THEN before it.",
		"IF THEN has no matching ENDIF."
	]);
});
