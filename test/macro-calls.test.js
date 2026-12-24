const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getDetailedExecutionTrace, getPathStep } = require("../src/MetaExecutionTrace");
const { readCall } = require("../src/MetaSubprograms");
const { analyzeVisionRange, analyzeChronobladeRange, createMotionCheck, estimateMotionAtLine, getMacroValueAtLine, parseWords } = require("../src/MetaMotionEngine");
const { getToolRanges } = require("../src/MetaToolModel");
const { inspectOrphanMacros } = require("../src/MetaMacroInspection");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildMacroHistoryPayload } = require("../src/kaijuSense/macroHistory");
const { makeTraceTooltip } = require("../src/kaijuTrace/statusBar");
const { buildNMap } = require("../src/kaijuNMap/model");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const SETTINGS = { callCode: 98, macroCode: 65, m97: false };
const trace = (source, options = { includeDecompositionData: true }) => buildExecutionTrace(makeDocument(source), options);
const linesRun = source => trace(source).executionEntries.map(entry => entry.lineNumber + 1);
// The values a line's macros had, each time it ran.
const valuesAt = (source, lineNumber) => trace(source).executionEntries.filter(entry => entry.lineNumber === lineNumber - 1).map(entry => entry.macroValues);
const alertsOf = document => {
	let found = [];
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	return found;
};

test.afterEach(() => {
	configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
	configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
});
test.beforeEach(() => machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } }));

test("a macro call's arguments become local macros", () => {
	const args = text => Object.fromEntries(readCall(text, SETTINGS).args);
	assert.deepEqual(args("G65 P9010 A1 B2 C3 D4 E5 F6 H7 I8 J9 K10 M11 Q12 R13 S14 T15 U16 V17 W18 X19 Y20 Z21"), {
		"#1": "1", "#2": "2", "#3": "3", "#7": "4", "#8": "5", "#9": "6", "#11": "7", "#4": "8", "#5": "9", "#6": "10", "#13": "11",
		"#17": "12", "#18": "13", "#19": "14", "#20": "15", "#21": "16", "#22": "17", "#23": "18", "#24": "19", "#25": "20", "#26": "21"
	});
	assert.deepEqual(args("G65 P1 A1 B2 I4 J5 K6 I7 J8 K9 I10"), { "#1": "1", "#2": "2", "#4": "4", "#5": "5", "#6": "6", "#7": "7", "#8": "8", "#9": "9", "#10": "10" });
	assert.deepEqual(args("G65 P1 K6 I7 K9"), { "#6": "6", "#7": "7", "#9": "9" }, "out of order is the next group");
	assert.deepEqual(args("G65 A1.1 B-2.2 D3.3 I4.4 I7.7 P1"), { "#1": "1.1", "#2": "-2.2", "#4": "4.4", "#7": "7.7" }, "the last one for #7 counts");
	assert.deepEqual(args(`G65 P1 ${"I1".repeat(12)}`).length, undefined);
	assert.equal(Object.keys(args(`G65 P1 ${"I1 J1 K1 ".repeat(12)}`)).at(-1), "#33");
	assert.deepEqual(readCall("N5 G91 G65 P9010 L2 X10.", SETTINGS), { kind: "call", program: "9010", repeats: "2", args: [["#24", "10."]], rest: "N5 G91".padEnd(24) });
	assert.equal(readCall("G650 P1", SETTINGS), undefined);
	assert.equal(readCall("G65 P1", { ...SETTINGS, macroCode: undefined }), undefined);
	assert.deepEqual(linesRun("O1\nG65 P9010 M30\nM30\nO9010\nM99"), [1, 2, 4, 5, 3], "M30 here is an argument");
});

test("a called macro program has its own #1 to #33, and the caller gets its own back", () => {
	const source = "O1\n#1=5\n#100=1\nG65 P9 X[#1+2]\n#102=#1\n#103=#24\nM30\nO9\n#101=#24\n#1=99\n#100=#100+1\nM99";
	assert.deepEqual(valuesAt(source, 9), [{ "#24": 7, "#101": 7 }]);
	assert.deepEqual(valuesAt(source, 5), [{ "#1": 5, "#102": 5 }]);
	const result = trace(source);
	assert.equal(result.executionEntries.at(-3).macroValues["#102"], 5);
	assert.deepEqual([...result.assumptions.keys()], ["#24"], "#24 was set in the macro program, not here");
	assert.deepEqual(valuesAt(source, 4)[0]["#1"], 5, "the call's own line reads the caller's");
	assert.equal(valuesAt("O1\n#1=5\nM98 P9\n#102=#1\nM30\nO9\n#1=99\nM99", 4)[0]["#102"], 99, "M98 shares them");
	// Nested, with a subprogram between.
	const nested = "O1\n#1=1\nG65 P2 A2\n#100=#1\nM30\nO2\nM98 P3\n#101=#1\nM99\nO3\nG65 P4 A3\nM99\nO4\n#1=#1+10\n#102=#1\nM99";
	assert.deepEqual([valuesAt(nested, 4)[0]["#100"], valuesAt(nested, 8)[0]["#101"], valuesAt(nested, 15)[0]["#102"]], [1, 2, 13]);
});

test("L repeats a macro call with the same arguments, and a caller's loop isn't mistaken for endless", () => {
	const source = "O1\nG65 P9 L3 A1\nM30\nO9\n#1=#1+1\n#100=#100+#1\nM99";
	assert.deepEqual(valuesAt(source, 5).map(values => values["#1"]), [2, 2, 2]);
	assert.deepEqual(linesRun("O1\nG65 P9 L0\nM30\nO9\nM99"), [1, 2, 3]);
	const loop = trace("O1\n#1=0\nWHILE[#1LT3]DO1\nG65 P9 A5\n#1=#1+1\nEND1\nM30\nO9\nGOTO 1\nN1\nM99");
	assert.equal(loop.status, "ready");
	assert.deepEqual(loop.problems, []);
	assert.equal(trace("O1\nN1 G65 P9 A5\nGOTO 1\nO9\nM99").status, "repeating");
});

test("an argument left out is empty: not zero, but reads as zero", () => {
	const check = call => valuesAt(`O1\n${call}\nM30\nO9\n#100=0\nIF[#24EQ#0]THEN #100=1\n#101=#24+2\n#102=#24\n#103=#103\nIF[#24EQ0]THEN #103=1\nIF[#24NE#0]THEN #103=2\nM99`, 7)[0];
	assert.equal(check("G65 P9")["#101"], 2);
	const taken = (call, condition) => trace(`O1\n${call}\nM30\nO9\nIF[${condition}]GOTO9\nM99\nN9M99`).executionEntries.some(entry => entry.lineNumber === 6);
	for (const [call, results] of [["G65 P9", [true, false, false, true, true]], ["G65 P9 X0", [false, true, true, false, true]], ["G65 P9 X5.", [false, true, false, true, false]], ["G65 P9 X#5 (#5 IS EMPTY)", undefined]]) {
		if (results) assert.deepEqual(["#24EQ#0", "[#24]NE[#0]", "#24EQ0", "#24NE0", "#24LE0"].map(condition => taken(call, condition)), results, call);
	}
	assert.equal(trace("O1\nG65 P9\nM30\nO9\n#100=#24\n#101=#1*2\nM99").status, "ready", "an argument left out isn't assumed");
	// Passing an empty macro on leaves the argument out.
	assert.equal(valuesAt("O1\nG65 P8\nM30\nO8\nG65 P9 X#5\nM99\nO9\n#100=#24\nM99", 8)[0]["#100"], null);
	// In the main program, a macro it never sets could be either.
	assert.deepEqual(["#500EQ#0", "#500EQ0", "#500NE#0"].map(condition => trace(`IF[${condition}]GOTO9\nM30\nN9M30`).executionEntries.length), [2, 2, 2]);
	assert.equal(trace("#500=0\nIF[#500EQ#0]GOTO9\nM30\nN9M30").executionEntries.at(-1).lineNumber, 2, "0 isn't empty");
	assert.equal(trace("#500=#0\nIF[#500EQ#0]GOTO9\nM30\nN9M30").executionEntries.at(-1).lineNumber, 3);
});

test("an address with an empty macro is ignored", () => {
	const empty = new Map([["#1", null], ["#2", 4]]);
	assert.deepEqual(parseWords("G1 X#1 Y#2 Z-#1 A[#1]", empty).map(word => word.letter + word.value), ["G1", "Y4", "A0"]);
	const source = "O1\nG90 G0 X5. Y5. Z0.\nG65 P9 Y20.\nM30\nO9\nG1 X#24 Y#25 F100.\nM99";
	const { rows } = analyzeVisionRange(makeDocument(source), undefined, { machineMode: "mill", executionTrace: trace(source) });
	const move = rows.find(row => row.lineNumber === 6 && row.end);
	assert.deepEqual([move.end.x, move.end.y], [5, 20]);
});

test("a macro program that isn't found is skipped with a warning", () => {
	const source = "O1\nN1 G0 X0.\nG65 P9810 Z5. F3000.\nG65 P9811 X10.\nG65 P9810 Z20.\nG1 X10. F100.\nM30";
	const result = trace(source);
	assert.equal(result.status, "ready");
	assert.deepEqual(result.executionEntries.map(entry => entry.lineNumber + 1), [1, 2, 3, 4, 5, 6, 7]);
	const alerts = alertsOf(makeDocument(source)).filter(item => item.code === "skippedCall");
	assert.deepEqual(alerts.map(item => [item.severity, item.range.start.line, item.message]), [
		[vscode.DiagnosticSeverity.Warning, 2, "Skipped this macro call: could not find program O9810 in this file or its folder. Anything it moves or sets is missing. The same on 1 other line."],
		[vscode.DiagnosticSeverity.Warning, 3, "Skipped this macro call: could not find program O9811 in this file or its folder. Anything it moves or sets is missing."]
	]);
	configurationValues.set("kaijuNC.alerts.notSimulated.enabled", false);
	assert.deepEqual(alertsOf(makeDocument(source)).filter(item => item.code === "skippedCall"), []);
	configurationValues.delete("kaijuNC.alerts.notSimulated.enabled");
	assert.match(makeTraceTooltip(result), /Line 3: Skipped this macro call/);
	assert.match(trace("G65 X1.\nM30").problems[0].message, /no program number \(P\)/);
	assert.match(trace("G65 P1.5\nM30").problems[0].message, /its P \(1\.5\) must be a whole number/);
	assert.equal(trace("O1\nG65 P1\nM30").stopReason, "error", "nested too deep stops");

	const vision = analyzeVisionRange(makeDocument(source), undefined, { machineMode: "mill", executionTrace: result }).rows;
	const marker = vision.find(row => row.lineNumber === 3 && row.notSimulated);
	assert.match(marker.warnings[0], /could not find program O9810/);
	assert.deepEqual(vision.filter(row => /subprogram/.test(row.markerKind)), []);
	const report = analyzeChronobladeRange(makeDocument(source), undefined, { machineMode: "mill", executionTrace: result });
	assert.equal(report.summary.unknownTimeRows, 3);
	const rows = buildNMap(makeDocument(source), result).blocks.flatMap(block => block.rows);
	assert.deepEqual(rows.map(row => [row.kind, row.target, row.count, row.skipped]), [["call", "O9810", 0, true], ["call", "O9811", 0, true], ["call", "O9810", 0, true]]);
});

const CALLER = "O1\nG90 G0 X0. Y0. Z5.\nT1 M6\nF100.\n#1=3.\nG65 P9010 X10. Z-2. T5\nG1 X#1\nM30\nO9010\nIF[#24 EQ #0]THEN #3000=1\nG1 X#24\nG1 Z#26\nM99";

test("every report follows a macro call", async () => {
	const document = makeDocument(CALLER, { uri: "macro-call.nc" });
	const detailed = getDetailedExecutionTrace(document, { includePlaybackData: true, includeDecompositionData: true });
	assert.equal(detailed.status, "ready");
	const { rows } = analyzeVisionRange(document, undefined, { machineMode: "mill", executionTrace: detailed });
	assert.deepEqual(rows.filter(row => /subprogram/.test(row.markerKind)).map(row => row.instruction), ["Enter O9010", "Leave O9010"]);
	assert.deepEqual(rows.filter(row => row.end && row.lineNumber >= 7).map(row => [row.lineNumber, row.end.x, row.end.z, row.tool]), [[11, 10, 5, "T1"], [12, 10, -2, "T1"], [7, 3, -2, "T1"]], "T5 is an argument");
	assert.equal(rows.some(row => row.notSimulated), false);
	assert.deepEqual(getToolRanges(document).map(range => range.tool), ["T1"]);

	const { text } = await decomposeDocument(document, { promptForUnknownMacros: false });
	assert.match(text, /Run O9010[\s\S]*#24=10; 10 EQ empty; FALSE[\s\S]*G01 X10\.000[\s\S]*G01 Z-2\.000[\s\S]*Return from O9010[\s\S]*G01 X3\.000/);

	const { entries } = buildMacroHistoryPayload(document, 0);
	const call = entries.find(entry => entry.lineNumber === 5);
	assert.deepEqual(call.macroChanges.map(change => [change.macro, change.previous, change.current]).sort(), [["#1", 3, undefined], ["#20", undefined, 5], ["#24", undefined, 10], ["#26", undefined, -2]]);
	const back = entries.find(entry => entry.lineNumber === 12);
	assert.deepEqual(back.macroChanges.find(change => change.macro === "#1"), { macro: "#1", previous: undefined, current: 3 });
	assert.deepEqual(alertsOf(document).filter(item => /9010|#24|#26|not simulated/i.test(item.message)).map(item => item.message), []);
});

test("Sense reads a macro program's moves with its arguments", () => {
	const document = makeDocument("O1\nG90 G0 X0. Y0. Z5.\n#1=3.\nG65 P9 X10.\nG1 X#1\n#100=#2+1\nG1 X#2\nM30\nO9\nG1 X#24 F100.\nG1 Y#1\nM99");
	const result = buildExecutionTrace(document, { recordPath: true });
	const path = result.executionPath;
	const read = step => ({ path, step, readStep: getPathStep });
	const stepOf = line => path.steps.findIndex((_, step) => getPathStep(path, step).lineNumber === line);
	const move = line => estimateMotionAtLine(document, line, { code: 1 }, { machineMode: "mill" }, read(stepOf(line)));
	assert.equal(move(9).end.x, 10);
	assert.equal(move(4).end.x, 3);
	assert.equal(move(6).end.x, 0, "#2, assumed by the main program");
	assert.equal(getMacroValueAtLine(document, 9, "#24", {}, read(stepOf(9))), 10);
	assert.equal(getMacroValueAtLine(document, 10, "#1", {}, read(stepOf(10))), null);
	assert.equal(getMacroValueAtLine(document, 3, "#1", {}, read(stepOf(3))), 3, "the call's own line reads the caller's");
	assert.deepEqual(result.lineMacroHistories.get("10:#1").values, [null]);
});

test("Alert's motion checks use the arguments, and never guess one", () => {
	const run = (source, checks) => {
		const document = makeDocument(source);
		const check = createMotionCheck(document, { machineMode: "mill", toolChangeZ: 20 }, checks);
		buildExecutionTrace(document, { visitLine: check.visitLine });
		return check.finish();
	};
	const low = source => run(source, { toolChanges: true }).lowToolChanges.map(item => [item.lineNumber + 1, item.z]);
	const macro = "\nM30\nO9\nG0 Z#26\nM99";
	assert.deepEqual(low(`G0 Z50.\nG65 P9 Z3.\nT1 M6${macro}`), [[3, 3]]);
	assert.deepEqual(low(`G0 Z50.\nG65 P9\nT1 M6${macro}`), [], "Z with an empty macro doesn't move");
	assert.deepEqual(low(`G0 Z50.\nG65 P9 Z#500\nT1 M6${macro}`), [], "#500 isn't known");
	assert.deepEqual(low(`#26=40.\nG0 Z#26\nG65 P9 Z3. L2\nG0 Z#26\nT1 M6${macro}`), [], "the caller's #26 is back");
	assert.deepEqual(low(`G0 Z50.\n#1=0\nWHILE[#1LT2]DO1\nG65 P9 Z[10.-#1*5.]\nG65 P9\n#1=#1+1\nEND1\nT1 M6${macro}`), [[8, 5]], "a looped line with and without its Z");
});

test("a machine's signed-angle setting reaches Trace, motion and Decomposition", async () => {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const normalize = changes => machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", ...changes }])[0].signedAngles;
	assert.equal(normalize({ signedAngles: undefined }), false);
	assert.throws(() => normalize({ signedAngles: "yes" }));
	const source = "G90 G0 X0 Y0\n#1=ASIN[-0.5]\n#2=ATAN[-1]/[-1]\nIF[#1 LT 0]GOTO9\nG0 X#1 Y#2\nN9 M30";
	const results = async () => {
		const document = makeDocument(source);
		return {
			traced: valuesAt(source, 5).map(values => [values["#1"], values["#2"]]),
			written: analyzeVisionRange(document, undefined, machine.getMachineModeForDocument(document).motionOptions).rows.filter(row => row.lineNumber === 5 && row.end).map(row => [row.end.x, row.end.y]),
			decomposed: (await decomposeDocument(document, { promptForUnknownMacros: false })).text.match(/#[12] = -?\d+/g)
		};
	};
	const off = await results();
	assert.deepEqual(off.traced.map(pair => pair.map(Math.round)), [[330, 225]]);
	assert.deepEqual(off.written.map(pair => pair.map(Math.round)), [[330, 225]]);
	assert.deepEqual(off.decomposed, ["#1 = 330", "#2 = 225"]);
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...base, id: "shop", label: "Shop", signedAngles: true }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	const on = await results();
	assert.deepEqual(on.traced, [], "ASIN[-0.5] is -30, so the IF jumps past line 5");
	assert.deepEqual(on.written.map(pair => pair.map(Math.round)), [[-30, -135]]);
	assert.deepEqual(on.decomposed, ["#1 = -30", "#2 = -135"]);
});

test("arguments from a call in the same file count as defined", () => {
	const undefinedIn = source => inspectOrphanMacros(makeDocument(source), { ignoredMacros: "" }).undefinedUses.map(item => item.macro);
	assert.deepEqual(undefinedIn("O1\nG65 P9 X1.\nM30\nO9\nIF[#24EQ#0]GOTO1\nG1 X#24 Y#25\nN1M99"), ["#25"]);
	assert.deepEqual(undefinedIn("O1\nG65 P8 X1.\nM30\nO9\nG1 X#24\nM99"), ["#24"]);
});

test("a machine can count empty macros as zero", () => {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const normalize = changes => machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", ...changes }])[0].emptyMacros;
	assert.equal(normalize({ emptyMacros: undefined }), "empty");
	assert.throws(() => normalize({ emptyMacros: "maybe" }));
	const results = source => {
		const document = makeDocument(source);
		const detailed = getDetailedExecutionTrace(document, { includePlaybackData: true });
		const passive = buildExecutionTrace(document, { recordPath: true });
		const step = passive.executionPath.steps.length - 2;
		return {
			taken: ["#24EQ#0", "#24EQ0", "#24NE#0"].map(condition => trace(`O1\nG65 P9\nM30\nO9\nIF[${condition}]GOTO9\nM99\nN9M99`).executionEntries.some(entry => entry.lineNumber === 6)),
			traced: analyzeVisionRange(document, undefined, { machineMode: "mill", executionTrace: detailed }).rows.filter(row => row.lineNumber === 5 && row.end).map(row => row.end.x),
			written: analyzeVisionRange(document, undefined, machine.getMachineModeForDocument(document).motionOptions).rows.filter(row => row.lineNumber === 5 && row.end).map(row => row.end.x),
			hover: estimateMotionAtLine(document, 4, { code: 1 }, { machineMode: "mill", emptyMacros: machine.getEmptyMacros(document) }, { path: passive.executionPath, step, readStep: getPathStep })?.end.x,
			initial: detailed.initialMacroValues
		};
	};
	const source = "G90 G0 X5. Y5.\nG1 F100.\n#100=#0\n#101=#100\nG1 X#101 Y9.\nM30";
	assert.deepEqual(results(source), { taken: [true, false, false], traced: [5], written: [5], hover: 5, initial: {} });
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...base, id: "shop", label: "Shop", emptyMacros: "zero" }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	assert.deepEqual(results(source), { taken: [true, true, false], traced: [0], written: [0], hover: 0, initial: {} });
	assert.deepEqual(valuesAt("O1\nG65 P9\nM30\nO9\n#100=#24\nM99", 5)[0], { "#24": 0, "#100": 0 });
	const document = makeDocument("O1\nG0 Z50.\nG65 P9\nT1 M6\nM30\nO9\nG0 Z#26\nM99");
	const check = createMotionCheck(document, { machineMode: "mill", toolChangeZ: 20, emptyMacros: "zero" }, { toolChanges: true });
	buildExecutionTrace(document, { visitLine: check.visitLine });
	assert.deepEqual(check.finish().lowToolChanges.map(item => item.z), [0]);
});
