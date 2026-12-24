const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { getMachinePresets } = require("../src/MetaMachinePresets");
const { buildExecutionTrace, getDetailedExecutionTrace, getLineOccurrence, getPathStep, readProgramFlow } = require("../src/MetaExecutionTrace");
const { readCall, findPrograms, areProgramFilesCurrent } = require("../src/MetaSubprograms");
const { analyzeVisionRange, analyzeChronobladeRange } = require("../src/MetaMotionEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildNMap } = require("../src/kaijuNMap/model");
const { getProgramSections } = require("../src/MetaProgramSections");

const DETAIL = { includeDecompositionData: true };
const trace = (source, options = DETAIL) => buildExecutionTrace(makeDocument(source), options);
const linesRun = source => trace(source).executionEntries.map(entry => entry.lineNumber + 1);
const problemOf = source => {
	const result = trace(source);
	return [result.stopReason, result.stopLine + 1, ...result.problems.map(problem => problem.message)];
};
const alertsOf = document => {
	let found = [];
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	return found;
};

const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const DEFAULT_MACHINE = "kaijuNC.machineProfiles.defaultProfile";
function useMachine(changes) {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	configurationValues.set(MACHINES, [{ ...base, id: "shop", label: "Shop", ...changes }]);
	configurationValues.set(DEFAULT_MACHINE, "shop");
}
test.beforeEach(() => machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } }));
test.afterEach(() => {
	configurationValues.delete(MACHINES);
	configurationValues.delete(DEFAULT_MACHINE);
});

test("M98 H and Q run an N block of the same program, then come back", () => {
	for (const word of ["H21", "Q21"]) {
		assert.deepEqual(linesRun(`M98 ${word}\nM30\nN21\nG0 X1.\nM99`), [1, 3, 4, 5, 2], word);
	}
	assert.deepEqual(linesRun("M98 H21 L3\nM30\nN21\nM99"), [1, 3, 4, 3, 4, 3, 4, 2], "L3 runs it three times");
	assert.deepEqual(linesRun("M98 H21 L0\nM30\nN21\nM99"), [1, 2], "L0 doesn't run it");
	assert.deepEqual(linesRun("#1=20\nM98 H[#1+1] L#2\nM30\nN21\nM99"), [1, 2, 3], "L#2, read as 0");
});

test("M98 P runs a program in the same file", () => {
	assert.deepEqual(linesRun("O1\nM98 P1000 L2\nG0 X0\nM30\nO1000\nG0 X1.\nM99"), [1, 2, 5, 6, 7, 5, 6, 7, 3, 4]);
	assert.deepEqual(linesRun("G0 X0\nM98 P0007\nM30\nO7 (SUB)\nM99"), [1, 2, 4, 5, 3], "a main program with no number; leading zeros");
	assert.deepEqual(linesRun("O1\nM98 P1000 H20\nM30\nO1000\nN10\nN20\nM99"), [1, 2, 6, 7, 3], "from an N number in it");
	assert.deepEqual(linesRun("O1\n/M98 P2\nM30\nO2\nM98 P3\nM99\nO3\nM99"), [1, 2, 4, 5, 7, 8, 6, 3], "calls within calls");
});

test("a call's own words are read, and the rest of its block runs first", () => {
	const settings = { callCode: 98, m97: false };
	const block = "N5 X10. M98 P1000 L2";
	assert.deepEqual(readCall(block, settings), { kind: "call", program: "1000", sequence: undefined, repeats: "2", rest: "N5 X10.".padEnd(block.length) });
	assert.equal(readCall("G98 P1000", settings), undefined);
	assert.equal(readCall("#98=1 M980", settings), undefined);
	assert.equal(readCall("M98 P1000", { callCode: undefined, m97: false }), undefined);
	const entries = trace("G90 G0 X0.\nX10. M98 H5\nM30\nN5\nM99").executionEntries;
	assert.equal(entries[1].effectiveCodeLine.trim(), "X10.");
	assert.deepEqual(entries.map(entry => entry.call && entry.call.kind), [undefined, "call", undefined, "return", undefined]);
});

test("macros are shared, and a loop open in the caller stays the caller's", () => {
	const result = trace("#1=0\nWHILE[#1LT3]DO1\nM98 H50\nEND1\nM30\nN50\n#1=#1+1\n#2=0\nWHILE[#2LT2]DO1\n#2=#2+1\nEND1\nM99");
	assert.equal(result.status, "ready");
	assert.deepEqual(result.problems, []);
	assert.equal(result.lineMacroHistories.get("6:#1").count, 3);
	assert.equal(trace("WHILE[#1LT2]DO1\nM98 H50\nEND1\nM30\nN50\nM99\nEND1").status, "repeating", "a loop nothing changes");
});

test("M99 P returns to an N number, and M99 in the main program ends the run", () => {
	assert.deepEqual(linesRun("M98 H5\nG0 X1.\nN9\nM30\nN5\nM99 P9"), [1, 5, 6, 3, 4]);
	assert.deepEqual(linesRun("O1\nG0 X0.\nM99\nO2\nG0 X1.\nM99"), [1, 2, 3]);
	assert.equal(trace("G0 X0.\nM99").status, "ready");
	assert.deepEqual(linesRun("G0 X0.\nM99 P9\nG0 X1.\nN9\nM30"), [1, 2, 4, 5], "in the main program, M99 P is a jump");
	assert.deepEqual(linesRun("O1\nG0 X0.\nO2\nG0 X1.\nM99"), [1, 2], "a program ends at the next O number");
	assert.deepEqual(linesRun("M98 H5\nG0 X1.\nM30\nN5\nM30\nM99"), [1, 4, 5], "M30 ends it all, wherever it is");
});

test("a call that can't be followed stops Trace and is flagged", () => {
	const missing = "O1\nG0 X0.\nM98 P1000 (DRILL)\nM30";
	assert.deepEqual(problemOf(missing), ["error", 3, "Could not find program O1000 in this file or its folder."]);
	const [alert] = alertsOf(makeDocument(missing)).filter(item => item.code === "blockedCall");
	assert.deepEqual([alert.severity, alert.range.start.line, alert.range.start.character, alert.range.end.character, alert.message],
		[0, 2, 0, 9, "Blocked call. Could not find program O1000 in this file or its folder. Trace stops here."]);
	assert.deepEqual(problemOf("M98 H21\nM30"), ["error", 1, "Could not find N21."]);
	assert.deepEqual(problemOf("O1\nM98 P2 H21\nM30\nN21\nO2\nM99"), ["error", 2, "Could not find N21 in O2."]);
	assert.deepEqual(problemOf("M98\nM30"), ["error", 1, "This call has no program (P) or N number (H or Q) that KAIJU can follow."]);
	assert.deepEqual(problemOf("M98 H1.5\nM30"), ["error", 1, "This call's N number (1.5) must be a whole number."]);
	assert.deepEqual(problemOf("O1\nM98 P2\nM30\nO2\nG0 X0.\nO3\nM99"), ["error", 5, "O2 has no M99 to return with."]);
	assert.deepEqual(problemOf("O1\nM98 P1\nM30"), ["error", 2, "Calls are nested more than 10 deep."]);
	assert.deepEqual(problemOf("M98 H5\nM30\nN5\nM99 P9"), ["error", 4, "M99 P9: could not find N9 in the calling program."]);
	assert.match(problemOf("M98 P31000\nM30")[2], /change Subprogram numbers on its machine page/);
	assert.equal(trace("GOTO 9\nM98 P1000\nN9\nM30").status, "ready", "a call that isn't reached is fine");
});

test("machine settings: long P numbers, and M97", () => {
	const source = "O1\nM98 P20007\nM30\nO7\nM99";
	assert.equal(trace(source).stopReason, "error");
	useMachine({ subprogramNumbers: "repeatsFirst" });
	assert.deepEqual(linesRun(source), [1, 2, 4, 5, 4, 5, 3]);
	assert.deepEqual(linesRun("O1\nM98 P20007 L1\nM30\nO20007\nM99"), [1, 2, 4, 5, 3], "with an L, P is only the program");
	assert.match(problemOf("M98 P20007\nM30")[2], /This machine reads P20007 as O7, 2 times\. For O20007, write L1 after it\./);
	assert.deepEqual(linesRun("M97 P5\nM30\nN5\nM99"), [1, 2]);
	useMachine({ m97LocalCall: true });
	assert.deepEqual(linesRun("M97 P5\nM30\nN5\nM99"), [1, 3, 4, 2]);
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", m97LocalCall: "yes" }]));
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", subprogramNumbers: "other" }]));
});

// FANUC B-64484EN/03, p. 274-275. Haas's P is only the program.
test("only the FANUC presets read the count from a long P", () => {
	const repeatsFirst = getMachinePresets().filter(({ machine }) => machine.subprogramNumbers === "repeatsFirst");
	assert.deepEqual(repeatsFirst.map(({ preset }) => preset.id).sort(), ["dn-lynx-lathe", "fanuc-lathe-a", "fanuc-lathe-b", "fanuc-lathe-c", "fanuc-mill"]);
	assert.ok(repeatsFirst.every(({ machine }) => /FANUC/.test(machine.control)));
});

test("each program in a file has its own N numbers", () => {
	assert.deepEqual(findPrograms(["%", "", "O1", "G0", "O2"]), [{ number: 1, startLine: 0, endLine: 3 }, { number: 2, startLine: 4, endLine: 4 }]);
	const source = "O1\nGOTO 10\nN10 M98 P2\nM30\nO2\nGOTO 10\nN5\nN10\nM99";
	assert.deepEqual(linesRun(source), [1, 2, 3, 5, 6, 8, 9, 4]);
	assert.deepEqual(readProgramFlow(makeDocument(source)).gotos.map(goto => goto.targetLine), [2, 7]);
	const messages = alertsOf(makeDocument(source)).map(item => item.message);
	assert.deepEqual(messages.filter(message => /N label|duplicate|out of order/i.test(message)), []);
	assert.ok(alertsOf(makeDocument("O1\nGOTO 10\nM30\nO2\nN10\nM99")).some(item => /"10" has no matching N label/.test(item.message)));
});

const CALLER = "O1\nG90 G0 X0. Y0. Z5.\nT1 M6\nG1 X10. F100.\nM98 P100 L2\nT2 M6\nG1 X0.\nM98 P100\nM30\nO100\nG91\nG1 Y5.\nG90\nM99";

test("Vision draws a called program's moves in the caller's tool, with enter and leave markers", async () => {
	const document = makeDocument(CALLER, { uri: "vision-calls.nc" });
	useMachine({ machineMode: "mill" });
	const mode = machine.getMachineModeForDocument(document);
	const options = { ...mode.motionOptions, machineMode: mode.profile.id, gCodeDialectId: mode.gCodeDialectId, defaultFeedMode: "perMinute", executionTrace: trace(CALLER) };
	const { rows } = analyzeVisionRange(document, undefined, options);
	const moves = rows.filter(row => row.type === "motion" && row.lineNumber === 12);
	assert.deepEqual(moves.map(row => [row.tool, row.end.y]), [["T1", 5], ["T1", 10], ["T2", 15]]);
	const marks = rows.filter(row => /^subprogram/.test(row.markerKind || "")).map(row => [row.markerKind, row.instruction, row.position.x, row.position.y]);
	assert.deepEqual(marks, [
		["subprogramEnter", "Enter O100 ×2", 10, 0], ["subprogramLeave", "Leave O100", 10, 10],
		["subprogramEnter", "Enter O100", 0, 10], ["subprogramLeave", "Leave O100", 0, 15]
	]);
	assert.equal(rows.some(row => row.notSimulated), false);
	const timed = analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.sourceLineNumber === 12 && row.type === "motion");
	assert.deepEqual(timed.map(row => row.timeSeconds), [3, 3, 3]);
	const written = analyzeVisionRange(document, undefined, { ...options, executionTrace: undefined }).rows;
	assert.match(written.find(row => row.notSimulated).warnings[0], /followed in Trace mode/);
});

test("a report on selected lines includes what the calls on them run", () => {
	useMachine({ machineMode: "mill" });
	const source = "O1\nG90 G94 G0 X0. Y0. Z5.\nG1 Z0. F100.\nM98 P100 L2\nG0 Z50.\nM30\nO100\nG91 G1 X10.\nM98 P200\nG90\nM99\nO200\nG1 Y5.\nM99";
	const document = makeDocument(source, { uri: "selected-calls.nc" });
	const mode = machine.getMachineModeForDocument(document);
	const options = { ...mode.motionOptions, machineMode: mode.profile.id, gCodeDialectId: mode.gCodeDialectId, defaultFeedMode: "perMinute", executionTrace: trace(source) };
	const run = (analyze, start, end) => analyze(document, { start: { line: start - 1 }, end: { line: end - 1 } }, options).rows
		.filter(row => row.type === "motion").map(row => row.sourceLineNumber ?? row.lineNumber);
	for (const analyze of [analyzeChronobladeRange, analyzeVisionRange]) {
		assert.deepEqual(run(analyze, 4, 4), [8, 13, 8, 13], "the call alone, with the call inside it");
		assert.deepEqual(run(analyze, 4, 5), [8, 13, 8, 13, 5]);
		assert.deepEqual(run(analyze, 5, 6), [5], "not the lines after it");
		assert.deepEqual(run(analyze, 12, 14), [13, 13], "the subprogram's own lines");
	}
	const marks = analyzeVisionRange(document, { start: { line: 3 }, end: { line: 3 } }, options).rows.filter(row => /^subprogram/.test(row.markerKind || "")).map(row => row.instruction);
	assert.deepEqual([marks[0], marks.at(-1)], ["Enter O100 ×2", "Leave O100"]);
});

test("Decomposition writes the calls out flat", async () => {
	const { text } = await decomposeDocument(makeDocument("O1\nG0 X0. M98 P2 L2\nM30\nO2\nN5 G1 Y1. F10.\nM99"), { promptForUnknownMacros: false });
	assert.doesNotMatch(text.replace(/\(.*?\)/g, ""), /M9[89]|O2/);
	assert.equal(text.match(/Y1/g).length, 2);
	assert.match(text, /Run O2, pass 1 of 2/);
	assert.match(text, /Run O2, pass 2 of 2/);
	assert.match(text, /Return from O2/);
});

test("the N map shows calls, with a subprogram as a block", () => {
	const source = "O1\nN1\nM98 H50 L3\nM98 P9\nN2\nM30\nN50\nM99\nO9 (SUB)\nG0 X0.\nM99";
	const document = makeDocument(source);
	const map = buildNMap(document, buildExecutionTrace(document, { recordPath: true }));
	const blocks = Object.fromEntries(map.blocks.map(block => [block.name, block]));
	assert.deepEqual(map.blocks.map(block => [block.name, block.runs]), [["N1", 1], ["N2", 1], ["N50", 3], ["O9", 1]]);
	assert.deepEqual(blocks.N1.rows.map(row => [row.kind, row.names, row.count, row.edges]), [
		["call", ["N50"], 3, [{ to: blocks.N50.id, count: 3 }]],
		["call", ["O9"], 1, [{ to: blocks.O9.id, count: 1 }]]
	]);
	assert.deepEqual([blocks.N1.next.count, blocks.N2.next.count, blocks.N50.next.count], [1, 0, 0]);
	assert.deepEqual(buildNMap(document, undefined).blocks[0].rows.map(row => [row.target, row.edges.length]), [["N50", 1], ["O9", 1]]);
	assert.equal(map.hiddenLabels, 0);
	const tools = getProgramSections(makeDocument("O1\nT1 M6\nM98 P9\nM30\nO9\nG0 X0.\nM99")).toolGroups;
	assert.deepEqual(tools.map(group => [group.tool, group.endLine]), [["T1", 3]], "a subprogram isn't part of the tool written above it");
});

test("a run that stops inside a call says where, and which counts could grow", () => {
	const document = makeDocument("N1\n#1=0\nN10\n#1=#1+1\nM98 H50\nIF[#1LT100000]GOTO10\nM30\nN50\nG0 X#1\nG0 X0.\nM99");
	const map = buildNMap(document, buildExecutionTrace(document, { recordPath: true, maxExecutionSteps: 6 * 1000 + 8 }));
	assert.equal(map.cutShort.message, "Stopped after 6008 execution steps.");
	assert.deepEqual(map.blocks.map(block => [block.name, Boolean(block.open)]), [["N1", false], ["N10", true], ["N50", false]]);
});

function withFolder(files, run) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-calls-"));
	try {
		for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
		return run(name => path.join(folder, name));
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}
const openFile = (file, options = {}) => makeDocument(fs.readFileSync(file, "utf8"), { fsPath: file, fileName: file, ...options });

test("M98 P runs a program from another file in the folder", () => {
	withFolder({
		"MAIN.nc": "O1\n#1=5\nG0 X0.\nM98 P1000 L2\nM98 P2000\nG0 X#1\nM30",
		"O1000.nc": "%\nO1000 (DRILL)\n#1=#1+1\nN10 G1 X#1 F100.\nM99\n%",
		"1000.txt": "not a program",
		"PATTERN.NC": "O2000\nM98 H7\nM99\nN7\nG0 Y1.\nM99"
	}, file => {
		const document = openFile(file("MAIN.nc"));
		const result = buildExecutionTrace(document, { ...DETAIL, recordPath: true });
		assert.deepEqual(result.problems, []);
		assert.equal(result.status, "ready");
		assert.deepEqual(result.executionEntries.map(entry => entry.external ? `${entry.external.name}:${entry.external.lineNumber + 1}` : entry.lineNumber + 1), [
			1, 2, 3, 4, "O1000.nc:1", "O1000.nc:2", "O1000.nc:3", "O1000.nc:4", "O1000.nc:5", "O1000.nc:1", "O1000.nc:2", "O1000.nc:3", "O1000.nc:4", "O1000.nc:5",
			5, "PATTERN.NC:1", "PATTERN.NC:2", "PATTERN.NC:4", "PATTERN.NC:5", "PATTERN.NC:6", "PATTERN.NC:3", 6, 7
		]);
		assert.deepEqual([...new Set(result.executionEntries.filter(entry => entry.external).map(entry => entry.lineNumber))], [3, 4], "they count as the call's line");
		assert.equal(result.executionEntries[7].effectiveCodeLine.trim(), "N10 G1 X#1 F100.");
		assert.equal(result.lineMacroHistories.get("5:#1").values[0], 7, "macros come back changed");
		assert.equal(getLineOccurrence(result, 3).count, 1);
		const texts = result.executionPath.steps.map((_, step) => getPathStep(result.executionPath, step)).filter(step => step.lineNumber >= document.lineCount);
		assert.equal(texts.length, 16);
		assert.ok(texts.every(step => step.text !== undefined));
		const map = buildNMap(document, result);
		assert.deepEqual(map.blocks, [], "no N codes of its own");
		assert.deepEqual([...result.calls.get(3)], [["O1000 (O1000.nc)", 2]]);
	});
});

test("which file a program number means", () => {
	withFolder({
		"MAIN.nc": "M98 P1000\nM30",
		"1000.nc": "O5\nM99",
		"O1000": "G0 X1.\nM99"
	}, file => assert.equal(buildExecutionTrace(openFile(file("MAIN.nc")), DETAIL).executionEntries[1].external.name, "O1000", "a file that says it is another program is passed over"));
	withFolder({ "MAIN.nc": "M98 P1000\nM30", "O1000.pdf": "O1000\nM99" }, file => assert.equal(buildExecutionTrace(openFile(file("MAIN.nc"))).stopReason, "error"));
	withFolder({ "O1000.nc": "O1000\nM98 P1000\nM99" }, file => assert.match(buildExecutionTrace(openFile(file("O1000.nc"))).problems[0].message, /nested/, "its own number is itself"));
});

test("an error in another file is reported on the call", () => {
	withFolder({ "MAIN.nc": "G0 X0.\nM98 P7\nM30", "O7.nc": "O7\nG0 X1.\nGOTO 99\nM99" }, file => {
		const document = openFile(file("MAIN.nc"));
		const result = buildExecutionTrace(document, DETAIL);
		assert.deepEqual([result.stopLine, result.problems], [1, [{ lineNumber: 1, message: "O7.nc, line 3: Could not find target N99.", kind: "blockedGoto" }]]);
		const blocked = alertsOf(document).find(item => item.code === "blockedGoto");
		assert.equal(blocked.range.start.line, 1);
		fs.writeFileSync(file("O7.nc"), "O7\nG2 X5. Y5. R1. F100.\nM99");
		assert.doesNotThrow(() => alertsOf(openFile(file("MAIN.nc"))));
	});
});

test("a trace is run again when a file it called, or couldn't find, changes", () => {
	withFolder({ "MAIN.nc": "M98 P7\nM98 P8\nM30", "O7.nc": "O7\nM99" }, file => {
		const document = openFile(file("MAIN.nc"));
		const first = getDetailedExecutionTrace(document, DETAIL);
		assert.equal(first.stopReason, "error");
		assert.equal(getDetailedExecutionTrace(document, DETAIL), first, "nothing changed");
		fs.writeFileSync(file("O8.nc"), "O8\nM99");
		assert.equal(areProgramFilesCurrent(document, first.programFiles), false);
		const second = getDetailedExecutionTrace(document, DETAIL);
		assert.equal(second.status, "ready");
		const open = openFile(file("O7.nc"), { version: 9 });
		vscode.workspace.textDocuments = [open];
		try {
			assert.equal(areProgramFilesCurrent(document, second.programFiles), false, "an open file is read from the editor");
		} finally {
			delete vscode.workspace.textDocuments;
		}
	});
});
