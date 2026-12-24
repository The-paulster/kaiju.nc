const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { maskProtectedRanges } = require("../src/MetaTextRanges");
const { findMacroAssignments } = require("../src/MetaMacroEngine");
const { getToolRanges } = require("../src/MetaToolModel");
const { analyzeChronobladeRange, analyzeVisionRange } = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");

test("protected text is masked once without changing source offsets", () => {
	const source = "G1 X1 (G0 X9) <G95> Z2";
	const masked = maskProtectedRanges(source);
	assert.equal(masked.length, source.length);
	assert.match(masked, /^G1 X1\s+Z2$/);
	assert.doesNotMatch(masked, /G0|G95/);
});

test("macro assignments use the shared tokenizer", () => {
	assert.deepEqual(findMacroAssignments("#100=1+2; #TOOL=ROUND[1.6]"), [
		{ macro: "#100", value: "1+2" },
		{ macro: "#TOOL", value: "ROUND[1.6]" }
	]);
});

test("tool ranges use the full shared macro evaluator", () => {
	const document = makeDocument("#100=ROUND[1.6]\nT#100\nG1 X1");
	assert.deepEqual(getToolRanges(document), [
		{ tool: "T2", colorIndex: 0, startLine: 1, endLine: 2 }
	]);
});

test("the tool a block calls is its T word, packed or not, and no other T", () => {
	for (const [block, tool] of [
		["N10T1M6", "T1"], ["N10T0101", "T0101"], ["M6T1", "T1"], ["G50S2000T0202", "T0202"], ["IF[#1EQ1]THENT3M6", "T3"], ["IF[#1 EQ 1] THEN T3 M6", "T3"],
		["G0 X#tap_dia T2", "T2"], ["G0 X[TAN[3.]] T6 M6", "T6"], ["X#g65_shift T5", "T5"], ["T[#1+4]", "T5"],
		["G0 Z#t5_length", undefined], ["DPRNT[T#1[20]]", undefined], ["#3=ATAN[1.]/[2.]", undefined], ["GOTO5", undefined], ["G65P1T5", undefined], ["N1G66.1 P1 T5", undefined]
	]) {
		assert.equal(getToolRanges(makeDocument(`#1=1\n${block}`))[0]?.tool, tool, block);
	}
});

test("on a mill T selects the next tool and M6 changes to it, in every report", () => {
	const mill = { machineMode: "mill", toolChangeSeconds: 4, initialPosition: { x: 0, y: 0, z: 0 } };
	const read = (source, options = mill) => {
		const document = makeDocument(source);
		const reports = [options, { ...options, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }].map(runtime => [
			analyzeVisionRange(document, undefined, runtime).rows.filter(row => row.type === "motion").map(row => row.tool),
			analyzeChronobladeRange(document, undefined, runtime).rows.filter(row => row.type === "tool").map(row => [row.lineNumber, row.instruction, row.timeSeconds])
		]);
		return { ranges: getToolRanges(document, options).map(range => [range.tool, range.startLine, range.endLine]), written: reports[0], traced: reports[1] };
	};
	const staged = read("T1 M6\nT2\nG0 X1. Y0.\nT2 M6\nT1\nG0 X5.\nM30");
	assert.deepEqual(staged.ranges, [["T1", 0, 2], ["T2", 3, 6]]);
	assert.deepEqual(staged.written, [["T1", "T2"], [[1, "T1", 4], [4, "T2", 4]]]);
	assert.deepEqual(staged.traced, staged.written);
	assert.deepEqual(read("T1M06\nG0X1.T2\nN3M6\nG0X5.\nM30").written, [["T1", "T2"], [[1, "T1", 4], [3, "T2", 4]]]);
	const loop = read("#1=1\nT#1\nWHILE[#1 LE 2] DO1\nM6\n#1=#1+1\nIF[#1 LE 2] THEN T#1\nG0 X#1\nEND1\nIF[#1 EQ 9] THEN T9 M6\nG0 X9.\nM30");
	assert.deepEqual(loop.traced, [["T1", "T2", "T2"], [[4, "T1", 4], [4, "T2", 4]]]);
	const passes = read("#1=1\nWHILE[#1 LE 3] DO1\nT#1 M6\nG0 X#1 Y0.\n#1=#1+1\nEND1\nM30");
	assert.deepEqual(passes.traced, [["T1", "T2", "T3"], [[3, "T1", 4], [3, "T2", 4], [3, "T3", 4]]], "each pass has its own tool");
	assert.deepEqual(read("G65 P9000 T5\nM30\nO9000\nT#20 M6\nG0 X1. Y0.\nM99").traced, [["T5"], [[4, "T5", 4]]], "the tool is the call's argument");
	const noM6 = "T1\nG0 X1. Y0.\nT2 (M6)\nG0 X5.\nM60\nM30";
	assert.deepEqual(read(noM6).written, [["T1", "T2"], [[1, "T1", 4], [3, "T2", 4]]]);
	assert.deepEqual(read("T0101\nG0 X50.\nT0202\nG0 X40.\nM6\nM30", { ...mill, machineMode: "latheDiameter" }).ranges, [["T0101", 0, 1], ["T0202", 2, 5]]);
});

test("Chronoblade does not read SQRT and TAN assignments as tool words", () => {
	const document = makeDocument(`T0303
#111 = 2.0000 * 3.14159265 * 7.000
#112 = #111 * TAN[3.000]
#113 = SQRT[#111 * #111 + #112 * #112]
#114 = SQRT[360.000 * 360.000 + #112 * #112]
#115 = 300.000 * #114 / #113
G01 X14.000 F[#115]`);
	const result = analyzeChronobladeRange(document, undefined, {
		machineMode: "latheDiameter",
		defaultFeedMode: "perMinute",
		toolChangeSeconds: 4,
		extraStationSeconds: 0.5
	});

	assert.deepEqual(result.rows.filter(row => row.type === "tool").map(row => row.instruction), ["T0303"]);
	assert.equal(result.summary.toolTimeSeconds, 4);
});

test("Vision classifies G46 as a compensation marker on standalone and motion blocks", () => {
	const standaloneRows = analyzeVisionRange(makeDocument("G0 X0\nG46\nG1 X1"), undefined, { initialPosition: { x: 0, y: 0, z: 0 } }).rows;
	const motionRows = analyzeVisionRange(makeDocument("G0 X0\nG46 G1 X1"), undefined, { initialPosition: { x: 0, y: 0, z: 0 } }).rows;

	assert.deepEqual(
		standaloneRows.map(row => ({ type: row.type, markerKind: row.markerKind, markerClass: row.markerClass })),
		[
			{ type: "motion", markerKind: "endpoint", markerClass: "endpoint" },
			{ type: "event", markerKind: "compensation", markerClass: "endpoint endpoint-compensation" },
			{ type: "motion", markerKind: "endpoint", markerClass: "endpoint" }
		]
	);
	assert.deepEqual(
		motionRows.map(row => ({ type: row.type, markerKind: row.markerKind, markerClass: row.markerClass })),
		[
			{ type: "motion", markerKind: "endpoint", markerClass: "endpoint" },
			{ type: "motion", markerKind: "compensation", markerClass: "endpoint endpoint-compensation" }
		]
	);
});

test("every way to write a tool is one tool, with one name and one color", () => {
	const lathe = { machineMode: "latheDiameter", gCodeDialectId: "fanucIso", samples: 24, toolChangeSeconds: 10, defaultFeedMode: "perMinute", rapidRate: 6000, xAxisMode: "diameter" };
	const mill = { ...lathe, machineMode: "mill", xAxisMode: "radius" };
	const list = (source, options) => getToolRanges(makeDocument(source), options).map(range => [range.tool, range.colorIndex, range.startLine]);
	const move = "\nG0 X50. Z5.\n";
	assert.deepEqual(list(`T0101${move}T0100${move}T0202${move}T0200${move}M30`, lathe), [["T0101", 0, 0], ["T0202", 1, 4]], "cancelling an offset isn't a tool change");
	assert.deepEqual(list(`T0100${move}T0101${move}T0102${move}T101${move}T1${move}T0202`, lathe).map(([tool, color]) => `${tool} ${color}`), ["T0101 0", "T0101 0", "T0101 0", "T0101 0", "T0101 0", "T0202 1"], "named by its first offset");
	assert.deepEqual(list("T1 M6\nG0 X1.\nT02 M6\nG0 X2.\nT01 M6\nG0 X3.\nT2 M6", mill).map(([tool, color]) => `${tool} ${color}`), ["T1 0", "T02 1", "T1 0", "T02 1"]);
	assert.deepEqual(list("T101 M6\nT1 M6", mill).map(([tool]) => tool), ["T101", "T1"], "a mill's T101 is tool 101");
	const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
	const { analyzeVisionRange } = require("../src/MetaMotionEngine");
	const document = makeDocument(`#1=1\nT0101${move}T[#1*100]${move}T[#1*100+2]${move}T0303${move}M30`);
	for (const extra of [{}, { executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }]) {
		const { rows } = analyzeVisionRange(document, undefined, { ...lathe, ...extra });
		assert.deepEqual([...new Set(rows.filter(row => row.type === "motion").map(row => `${row.tool} ${row.toolColor}`))].length, 2, "T100 and T102 stay on T0101's color");
		assert.deepEqual(rows.filter(row => row.type === "tool").map(row => row.instruction), ["T0101", "T0101", "T0101 -> T0303"]);
	}
});
