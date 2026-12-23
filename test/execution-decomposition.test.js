const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { attachTraceOutputLines, buildExecutionTrace, buildConditionalStructures } = require("../src/MetaExecutionTrace");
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

test("playback shows an assignment with the macro it sets and the values it read", () => {
	const shown = (source, options) => buildExecutionTrace(makeDocument(source), { includePlaybackData: true, ...options }).executionEntries.map(entry => entry.traceLine);
	assert.deepEqual(shown("(#103 = DEPTH)\n#101=5. (START)\n#101=#101-1\nIF[#101 GT 1.]THEN #103=#101/2\n#102=#101+1; #101=#102*2\n#[100+3]=#[100+#0+1]+1\n#depth=#0\nG1 X#101 Z[#101*2] F500.\nM30").slice(1), [
		"#101=5. (START)", "#101=5-1", "IF[#101 GT 1.]THEN #103=4/2",
		// #102 already has its new value there.
		"#102=4+1; #101=#102*2",
		"#[100+3]=10+1", "#depth=#0", "G1 X10 Z20 F500.", "M30"
	]);
	assert.deepEqual(shown("G90 G0 X5.\n#1=#5001\nX8.\n#1=#5001+#1"), ["G90 G0 X5.", "#1=5", "X8.", "#1=8+5"], "system variables as the line reads them");
	assert.equal(shown("#1=2.\nG0 X#1", { initialMacroOverrides: { "#1": 7 } })[0], "#1=2.");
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

test("each executed block gets its own output line, whatever the blocks around it give", async () => {
	const lineOf = async source => {
		const document = makeDocument(source, { uri: `output-lines-${Math.random()}.nc` });
		const trace = buildExecutionTrace(document, { includeDecompositionData: true });
		const { decompositionLines } = await decomposeDocument(document, { promptForUnknownMacros: false, executionTrace: trace });
		attachTraceOutputLines(trace, decompositionLines);
		attachTraceOutputLines(trace, decompositionLines);
		return trace.executionEntries.filter(entry => /^\s*(IF.*THEN )?G1/.test(entry.sourceLine))
			.map(entry => [entry.macroValues["#1"], Number.isFinite(entry.decompositionLineNumber) ? entry.traceLine : undefined]);
	};
	// Moves on every second pass only.
	assert.deepEqual(await lineOf("#1=0\n#2=1\nWHILE[#1 LT 4] DO1\n#1=#1+1\n#2=1-#2\nIF[#2 EQ 1] THEN G1 X#1 F100.\nEND1\nM30"),
		[[1, undefined], [2, "G01 X2.000 F100.000"], [3, undefined], [4, "G01 X4.000 F100.000"]]);
	// A called program's blocks share the calling line.
	const called = await lineOf("O1\nM98 P2000\nG1 X60.\nM30\nO2000\n#5=1\nG1 Z-1. F100.\nG1 X10.\nG1 Y10.\nM99");
	assert.deepEqual(called.map(([, line]) => line), ["G01 Z-1.000 F100.000", "G01 X10.000", "G01 Y10.000", "G01 X60.000"]);
});

test("interactive Decomposition asks for macros that only a word reads", async () => {
	const ask = vscode.window.showInputBox;
	const asked = [];
	vscode.window.showInputBox = async ({ prompt }) => {
		asked.push(prompt.replace(/^(Line \d+).*?(#\d+).*$/, "$1 $2"));
		return "7";
	};
	try {
		const source = [
			"(#500 STOCK DIAMETER)",
			"#1=#0",
			"IF [#2 EQ 7] THEN G0 Y#503 ELSE G0 Y#504",
			"G0 X#500 Z5. U#1",
			"G1 Z-[#501+1.] F100.",
			"#501=2.",
			"G1 X#501",
			"DPRNT[X#505[53]]",
			"M30"
		].join("\n");
		const { text, warnings } = await decomposeDocument(makeDocument(source));
		assert.deepEqual(asked, ["Line 3 #2", "Line 3 #503", "Line 4 #500", "Line 5 #501"], "the path first, then what its words read");
		assert.match(text, /G00 Y7\.000\nG00 X7\.000 Z5\.000\nG01 Z-8\.000 F100\.000/);
		assert.match(text, /^DPRNT\[X#505\[53\]\]$/m);
		assert.deepEqual(warnings, []);
		const passive = await decomposeDocument(makeDocument(source), { promptForUnknownMacros: false });
		assert.equal(asked.length, 4, "a passive run asks nothing");
		assert.ok(!passive.warnings.some(warning => /Assumed 0 for #500/.test(warning)));
	} finally {
		vscode.window.showInputBox = ask;
	}
});

test("Decomposition's comparison notes show the numbers of conditions written without spaces", async () => {
	const note = async condition => {
		const { text } = await decomposeDocument(makeDocument(`(#3 = STEP2AND3)\n#1=1\n#2=2\n#3=4\nIF[${condition}]THEN#4=1\nM30`), { promptForUnknownMacros: false });
		return text.match(/comparison L5: [^;]*; ([^;]*); (TRUE|FALSE)/).slice(1).join(" ");
	};
	assert.equal(await note("#1LT5"), "1 LT 5 TRUE");
	assert.equal(await note("#1+1GT0"), "2 GT 0 TRUE");
	assert.equal(await note("[#1EQ1]AND[#2EQ3]"), "1 EQ 1 AND 2 EQ 3 FALSE");
	assert.equal(await note("#1EQ1AND#1NE2"), "1 EQ 1 AND 1 NE 2 TRUE");
	assert.equal(await note("#step2and3 GT 5"), "4 GT 5 FALSE");
});

test("Decomposition says which stops and control writes its output leaves out", async () => {
	const { text, warnings } = await decomposeDocument(makeDocument("G90 G0 X0. Y0. Z5.\n#3006=1(FLIP PART)\n#1=0.05\n#2001=0.2-#1\n#5221=-20.\n#500=3\nN10 #3006=2\nG1 X5. F10.\nM30"), { promptForUnknownMacros: false });
	assert.deepEqual(warnings, [
		"Line 2: The operator stop #3006, FLIP PART, is left out of this output.",
		"Line 4: #2001 is set here, but this output leaves it out. On the machine it can change an offset or a setting.",
		"Line 7: The operator stop #3006 is left out of this output."
	]);
	assert.match(text, /\( Warnings: \)\n\( Line 2: The operator stop #3006, FLIP PART, is left out of this output\. \)/);
	const loop = await decomposeDocument(makeDocument("#1=0\nWHILE [#1 LT 3] DO1\n#1=#1+1\n#3006=1(CHECK)\nEND1\n#3000=1(DONE)\nM30"), { promptForUnknownMacros: false });
	assert.equal(loop.warnings.filter(warning => /3006/.test(warning)).length, 1, "once for a line in a loop");
	assert.equal(loop.warnings.some(warning => /#3000 is set/.test(warning)), false);
});

test("Decomposition writes a calculated spindle speed as a whole number, and nothing else", async () => {
	const { text } = await decomposeDocument(makeDocument("#1=200.\n#2=20.\nG97 S[1000*#1/[3.14159*#2]] M3\nG1 X[#2/3] F[#1/3]\nG65 P9 S[#1/3]\nM30"), { promptForUnknownMacros: false });
	assert.match(text, /^G97 S3183 M03$/m);
	assert.match(text, /^G01 X6\.666667 F66\.666667$/m);
	assert.match(text, /S66\.666667/, "S in a call is an argument");
});
