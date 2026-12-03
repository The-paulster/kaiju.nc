const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getDetailedExecutionTrace, getPathStep } = require("../src/MetaExecutionTrace");
const { getCallSettings, readCall, readArgumentBlock } = require("../src/MetaSubprograms");
const { analyzeVisionRange, analyzeChronobladeRange, createMotionCheck, estimateMotionAtLine, getMacroValueAtLine, isMoveBlock } = require("../src/MetaMotionEngine");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildNMap } = require("../src/kaijuNMap/model");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MILL = { machineMode: "mill" };
const trace = source => buildExecutionTrace(makeDocument(source), { includeDecompositionData: true });
const linesRun = source => trace(source).executionEntries.map(entry => entry.lineNumber + 1);
const valuesAt = (source, lineNumber) => trace(source).executionEntries.filter(entry => entry.lineNumber === lineNumber - 1).map(entry => entry.macroValues);
const movesOf = (source, options = {}) => analyzeVisionRange(makeDocument(source), undefined, { ...MILL, ...options }).rows.filter(row => row.type === "motion");
const alertsOf = document => {
	let found = [];
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	return found;
};

test.beforeEach(() => {
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
});
test.afterEach(() => configurationValues.delete("kaijuNC.chronoblade.machineMode"));

test("modal macro calls are read by the machine's codes", () => {
	const settings = getCallSettings(makeDocument("G0"));
	assert.deepEqual(readCall("N3 G66 P9010 R-10. L2", settings), { kind: "modal", program: "9010", repeats: "2", args: [["#18", "-10."]], rest: "N3".padEnd(21) });
	assert.equal(readCall("G66.1 P9 X1.", settings).eachBlock, true);
	assert.deepEqual(readCall("N9 G67", settings), { kind: "cancel", rest: "N9    " });
	assert.equal(readCall("G067", settings).kind, "cancel");
	for (const text of ["G670", "G667 P1", "G66.2 P1", "X66. Y67.", "M66"]) assert.equal(readCall(text, settings), undefined, text);
	assert.equal(readCall("G66 P1", { ...settings, modalCode: undefined }), undefined);
	// After G66.1 the block's words are arguments, with its last G and a late N.
	const block = readArgumentBlock("N5 G1 G90 X10. F20. N7", settings);
	assert.deepEqual(block.args, [["#24", "10."], ["#9", "20."], ["#10", "90"], ["#14", "7"]]);
	assert.equal(block.rest.replace(/\s+/g, " ").trim(), "N5 G1 G90 N7");
	for (const text of ["N5", "#1=5", "G67", "M99", ""]) assert.equal(readArgumentBlock(text, settings), undefined, text);
});

test("G66 runs its program after each move until G67", () => {
	// The drilling example in Mitsubishi's 700/70 Series manual, section 13.5.1.
	const source = "O1\nN1 G90 G54 G0 X0 Y0 Z0\nN2 G91 G0 X-50. Y-50. Z-200.\nN3 G66 P9010 R-10. Z-30. F100\nN4 X-50. Y-50.\nN5 X-50.\nN6 G67\nX5.\nM30\nO9010\nN10 G0 Z#18\nN20 G1 Z#26 F#9\nN30 G0 Z-[#18+#26]\nM99";
	assert.deepEqual(linesRun(source), [1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 6, 10, 11, 12, 13, 14, 7, 8, 9]);
	const result = trace(source);
	assert.equal(result.status, "ready");
	assert.deepEqual(movesOf(source, { executionTrace: result }).map(row => [row.lineNumber, row.end.x, row.end.y, row.end.z]), [
		[3, -50, -50, -200],
		[5, -100, -100, -200], [11, -100, -100, -210], [12, -100, -100, -240], [13, -100, -100, -200],
		[6, -150, -100, -200], [11, -150, -100, -210], [12, -150, -100, -240], [13, -150, -100, -200],
		[8, -145, -100, -200]
	]);
	// As written, the G66 block isn't a move either.
	assert.deepEqual(movesOf(source).filter(row => row.lineNumber === 4), []);
	assert.deepEqual(analyzeVisionRange(makeDocument(source), undefined, MILL).rows.filter(row => row.notSimulated).map(row => row.instruction), ["G66 not simulated"]);
});

test("only a move makes a modal call", () => {
	const isMove = text => isMoveBlock(text, MILL, new Map([["#1", null], ["#2", 5]]), new Map());
	for (const text of ["X1.", "G91 G28 Z0", "A90.", "G3 I-6.", "X#2", "X#100", "G43 H1 Z5."]) assert.equal(isMove(text), true, text);
	for (const text of ["", "G4 X1.", "M8", "F100.", "G10 L2 P1 X0", "G92 X0", "G52 X1.", "X#1", "S500 M3", "G65 P1 X5.", "G90"]) assert.equal(isMove(text), false, text);
	assert.equal(isMoveBlock("C90.", { machineMode: "latheDiameter" }, new Map(), new Map()), true);
	assert.deepEqual(linesRun("O1\nG66 P9\nG4 X1.\nM8\n#1=2\nX1.\nG67\nM30\nO9\nM99"), [1, 2, 3, 4, 5, 6, 9, 10, 7, 8]);
	// In a loop, a branch and a subprogram.
	assert.deepEqual(linesRun("O1\n#1=0\nG66 P9\nWHILE[#1LT2]DO1\n#1=#1+1\nX#1\nEND1\nIF[#1EQ2]THEN Y1.\nM98 P8\nG67\nM30\nO8\nX9.\nM99\nO9\nM99"),
		[1, 2, 3, 4, 5, 6, 15, 16, 7, 4, 5, 6, 15, 16, 7, 4, 8, 15, 16, 9, 12, 13, 15, 16, 14, 10, 11]);
});

test("a modal call inside another calls the older one after each of its own moves", () => {
	// Section 13.5.2, example 1.
	const source = "O1\nG66 P1001\nZ1.\nG66 P1002\nZ2.\nG67\nZ3.\nG67\nZ4.\nM30\nO1001\nX1.\nM99\nO1002\nX1.\nY1.\nM99";
	assert.deepEqual(linesRun(source), [1, 2, 3, 11, 12, 13, 4, 5, 14, 15, 11, 12, 13, 16, 11, 12, 13, 17, 6, 7, 11, 12, 13, 8, 9, 10]);
	assert.deepEqual(trace("O1\nG67\nM30").problems.map(problem => problem.message), ["G67 has no G66 to end. Many controls stop with an alarm."]);
});

test("a modal call's arguments are set once, and L repeats it", () => {
	const source = "O1\n#1=7\nG66 P9 A[#1-6] L2\n#1=8\nX1.\nX2.\nG67\n#100=#1\nM30\nO9\n#101=#1\n#1=#1+1\nM99";
	assert.deepEqual(valuesAt(source, 11).map(values => values["#1"]), [1, 2, 3, 4], "#1 carries on");
	assert.equal(valuesAt(source, 8)[0]["#1"], 8, "the caller has its own");
	assert.equal(trace(source).status, "ready");
	assert.deepEqual(linesRun("O1\nG66 P9 L0\nX1.\nG67\nM30\nO9\nM99"), [1, 2, 3, 4, 5]);
	// The macro's own count isn't an endless loop; the same values again is.
	assert.equal(trace("O1\nG66 P9 A1\nN1 X1.\nIF[#500LT5]GOTO1\nG67\nM30\nO9\n#500=#500+1\nM99").stopReason, "complete");
	assert.equal(trace("O1\nG66 P9 A1\nN1 X1.\nGOTO1\nO9\nM99").status, "repeating");
});

test("a modal program that isn't found is skipped, and the moves are still drawn", () => {
	const source = "O1\nG0 X0 Z5.\nG66 P77 Z-5.\nX1.\nX2.\nG67\nM30";
	const result = trace(source);
	assert.equal(result.status, "ready");
	assert.deepEqual(result.problems.map(problem => [problem.lineNumber + 1, problem.kind, problem.message]), [[3, "skippedCall", "Skipped this macro call: could not find program O77 in this file or its folder. Anything it moves or sets is missing."]]);
	assert.deepEqual(movesOf(source, { executionTrace: result }).map(row => [row.lineNumber, row.end.x, row.end.z]), [[4, 1, 5], [5, 2, 5]]);
	assert.deepEqual(alertsOf(makeDocument(source)).filter(item => item.code === "skippedCall").map(item => item.range.start.line), [2]);
	assert.deepEqual(buildNMap(makeDocument(`N1${source.slice(2)}`), result).blocks.flatMap(block => block.rows).map(row => [row.kind, row.target, row.skipped]), [["call", "O77", true]]);
});

test("G66.1 calls with each block's words", () => {
	const source = "O1\nG1 F100. X0 Y0\nG66.1 P9 A1\nN5 G0 X10. Y5. F20.\n#5=1\nG67\nX2.\nM30\nO9\n#100=#24\n#101=#10\n#102=#1\nM99";
	assert.deepEqual(linesRun(source), [1, 2, 3, 9, 10, 11, 12, 13, 4, 9, 10, 11, 12, 13, 5, 6, 7, 8]);
	assert.deepEqual([10, 11, 12].map(line => valuesAt(source, line).map(values => Object.values(values)[0])), [[null, 10], [null, 0], [1, null]]);
	const moves = movesOf(source, { executionTrace: trace(source) });
	assert.deepEqual(moves.map(row => [row.lineNumber, row.instruction, row.end.x, row.end.y]), [[7, "G0", 2, 0]], "the block doesn't move, but its G0 counts");
	const missing = trace("O1\nX0\nG66.1 P77\nX1.\nX2.\nG67\nX3.\nM30");
	assert.deepEqual([missing.status, missing.problems.length], ["ready", 1]);
	assert.deepEqual(missing.executionEntries.map(entry => entry.effectiveCodeLine.trim()), ["O1", "X0", "G66.1 P77", "", "", "", "X3.", "M30"]);
});

test("every report follows a modal call", async () => {
	const source = "O1\nN1 G90 G0 X0 Z5.\nF100.\nG66 P9 Z-2.\nX10.\nX20.\nG67\nM30\nO9\nG1 Z#26\nG0 Z5.\nM99";
	const document = makeDocument(source, { uri: "modal.nc" });
	const detailed = getDetailedExecutionTrace(document, { includePlaybackData: true, includeDecompositionData: true });
	const { rows } = analyzeVisionRange(document, undefined, { ...MILL, executionTrace: detailed });
	assert.deepEqual(rows.filter(row => /subprogram/.test(row.markerKind)).map(row => [row.lineNumber, row.instruction]), [[5, "Enter O9"], [12, "Leave O9"], [6, "Enter O9"], [12, "Leave O9"]]);
	assert.equal(analyzeChronobladeRange(document, undefined, { ...MILL, rapidRate: 1000, executionTrace: detailed }).summary.unknownTimeRows, 0);
	assert.match((await decomposeDocument(document, { promptForUnknownMacros: false })).text, /X10\.000[\s\S]*Run O9[\s\S]*G01 Z-2\.000[\s\S]*Return from O9[\s\S]*X20\.000[\s\S]*Run O9/);
	const calls = buildNMap(document, detailed).blocks.flatMap(block => block.rows);
	assert.deepEqual(calls.map(row => [row.kind, row.line, row.target, row.count]), [["call", 3, "O9", 2]], "counted on the G66");

	const { executionPath: path } = buildExecutionTrace(document, { recordPath: true });
	const steps = path.steps.map((_, step) => step).filter(step => getPathStep(path, step).lineNumber === 9);
	assert.deepEqual(steps.map(step => estimateMotionAtLine(document, 9, { code: 1 }, MILL, { path, step, readStep: getPathStep }).end.z), [-2, -2]);
	assert.equal(getMacroValueAtLine(document, 9, "#26", {}, { path, step: steps[1], readStep: getPathStep }), -2);
	assert.deepEqual(alertsOf(document).filter(item => /not simulated|G66|G67|not listed/i.test(item.message)).map(item => item.message), []);
});

test("Alert's motion checks keep a modal call's local macros, and never guess one", () => {
	const low = source => {
		const document = makeDocument(source);
		const check = createMotionCheck(document, { ...MILL, toolChangeZ: 20 }, { toolChanges: true });
		buildExecutionTrace(document, { visitLine: check.visitLine });
		return check.finish().lowToolChanges.map(item => item.z);
	};
	const macro = "\nG67\nT1 M6\nM30\nO9\nG90 G0 Z#26\n#26=#26-10.\nM99";
	assert.deepEqual(low(`G0 X0 Z50.\nG66 P9 Z25.\nX1.${macro}`), []);
	assert.deepEqual(low(`G0 X0 Z50.\nG66 P9 Z25.\nX1.\nX2.${macro}`), [15]);
	assert.deepEqual(low(`#500=15.\nG0 X0 Z50.\nG66 P9 Z#500\n#500=90.\nX1.${macro}`), [15], "read at the G66");
	assert.deepEqual(low(`G0 X0 Z50.\nG66 P9 Z#500\nX1.\nX2.${macro}`), [], "#500 isn't known");
});

test("a macro call's arguments set no feed, tool, spindle or stop as written", () => {
	for (const code of ["G65", "G66", "G66.1"]) {
		const { rows } = analyzeChronobladeRange(makeDocument(`G1 X0 F100.\nX10.\n${code} P9 F5. T7 S9 M30\nX20.\nM30`), undefined, MILL);
		assert.deepEqual(rows.filter(row => row.type === "motion").map(row => row.feed), [100, 100], code);
		assert.deepEqual(rows.filter(row => row.type === "tool"), [], code);
		assert.deepEqual(analyzeVisionRange(makeDocument(`${code} P9 M30`), undefined, MILL).rows.map(row => row.instruction), [`${code} not simulated`]);
	}
});

test("a sign can come before an expression in brackets", async () => {
	const source = "O1\n#1=-10.\n#2=3.\nG0 X0 Y0 Z0\nG0 X-#1 Y-[#1+#2] Z+[#2]\nM30";
	const document = makeDocument(source);
	const result = trace(source);
	for (const options of [{}, { executionTrace: result }]) assert.deepEqual(movesOf(source, options).map(row => [row.end.x, row.end.y, row.end.z]), [[10, 7, 3]]);
	assert.equal(result.executionEntries[4].traceLine, "G0 X10 Y7 Z3");
	assert.match((await decomposeDocument(document, {})).text, /G00 X10\.000 Y7\.000 Z3\.000/);
});
