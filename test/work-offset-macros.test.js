const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getAssumedMacros, getPathStep } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { analyzeVisionRange, analyzeChronobladeRange, createMotionCheck, estimateMotionAtLine, getMacroValueAtLine } = require("../src/MetaMotionEngine");

const MILL = { machineMode: "mill", gCodeDialectId: "fanucIso", defaultFeedMode: "perMinute", initialPosition: { x: 0, y: 0, z: 0 }, rapidRate: 10000 };
const LATHE = { ...MILL, machineMode: "latheDiameter", initialPosition: { x: 0, z: 0 } };
const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const DEFAULT_MACHINE = "kaijuNC.machineProfiles.defaultProfile";
const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;

test.beforeEach(() => {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
});
test.afterEach(() => {
	for (const key of ["kaijuNC.chronoblade.machineMode", MACHINES, DEFAULT_MACHINE]) configurationValues.delete(key);
});

// Vision's rows, as written and as run; both must agree.
function rowsOf(source, options = MILL) {
	const document = makeDocument(source);
	const strip = rows => rows.map(row => [row.lineNumber, row.type, row.instruction, row.points?.at(-1), row.end, row.warnings]);
	const written = analyzeVisionRange(document, undefined, options).rows;
	const run = analyzeVisionRange(document, undefined, { ...options, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }).rows;
	assert.deepEqual(strip(run), strip(written), source);
	return run;
}
// Where each move ends, from machine zero.
const endsOf = (source, options) => rowsOf(source, options).filter(row => row.type === "motion").map(row => { const { x, y, z } = row.points.at(-1); return [x, y, z]; });
const writesOf = (source, options) => rowsOf(source, options).filter(row => row.markerKind === "workOffset");
const traceOf = source => buildExecutionTrace(makeDocument(source), { includeDecompositionData: true, recordPath: true });
// What #1, #2 ... are given.
const readsOf = source => {
	const found = {};
	for (const entry of traceOf(source).executionEntries) for (const { macro, resolvedValue } of entry.assignments) if (/^#\d{1,2}$/.test(macro)) found[macro] = resolvedValue;
	return found;
};

test("#5221 and up set G54-G59, as in Mitsubishi's first example", () => {
	const source = "G28 X0 Y0 Z0\n#5221=-20. #5222=-20.\nG90 G00 G54 X0 Y0\n#5221=-90. #5222=-10.\nG90 G00 G54 X0Y0\nM02";
	assert.deepEqual(endsOf(source).slice(-2), [[-20, -20, 0], [-90, -10, 0]]);
	assert.deepEqual(writesOf(source).map(row => row.instruction), ["#5221 writes G54 X-20.000, #5222 writes G54 Y-20.000", "#5221 writes G54 X-90.000, #5222 writes G54 Y-10.000"]);
	for (const [index, frame] of ["G54", "G55", "G56", "G57", "G58", "G59"].entries()) {
		const first = 5221 + index * 20;
		assert.deepEqual(endsOf(`#${first}=1.\n#${first + 1}=2.\n#${first + 2}=3.\n${frame} G0 X10. Y10. Z10.`), [[11, 12, 13]], frame);
	}
});

test("the external offset moves every frame, as in Mitsubishi's second example", () => {
	const setup = "#5221=-10. #5222=-20. #5241=-30. #5242=-40.\n#5201=5. #5202=6.\nG54 G0 X0 Y0\nG55 X0 Y0\n";
	const move = "#5221=#5221+#5201\n#5222=#5222+#5202\n#5241=#5241+#5201\n#5242=#5242+#5202\n#5201=0 #5202=0\n";
	const ends = endsOf(`${setup}${move}G54 G0 X0 Y0\nG55 X0 Y0`);
	assert.deepEqual(ends, [[-5, -14, 0], [-25, -34, 0], [-5, -14, 0], [-25, -34, 0]], "no frame has moved");
	assert.deepEqual(readsOf(`${setup}${move}#1=#5221\n#2=#5242\n#3=#5201`), { "#1": -5, "#2": -34, "#3": 0 });
	assert.deepEqual(endsOf("#5203=-7.\nG53 G0 Z0\nG59 Z0"), [[0, 0, 0], [0, 0, -7]], "not machine coordinates");
});

test("the tool stays where it is, and reads its new position", () => {
	const source = "G90 G54 G0 X10.\n#5221=4.\n#1=#5001\n#5201=3.\n#2=#5001\nG91 X1.\nM30";
	assert.deepEqual(readsOf(source), { "#1": 6, "#2": 3 });
	assert.deepEqual(endsOf(source), [[10, 0, 0], [11, 0, 0]]);
	assert.deepEqual(endsOf("G55 G0 X10.\n#5221=4.\nG91 X1."), [[10, 0, 0], [11, 0, 0]], "another frame's offset");
});

test("a program reads the offsets it set, with a macro or G10", () => {
	assert.deepEqual(readsOf("G10 L2 P1 X-12.5 Z3.\n#1=#5221\n#2=#5223\nG91 G10 L2 P1 X0.5\n#3=#5221"), { "#1": -12.5, "#2": 3, "#3": -12 });
	assert.deepEqual(readsOf("#5221=0\n#1=#5221\n#5221=0.1\n#2=#5221\n#5241=#5221*2\n#3=#5241"), { "#1": 0, "#2": 0.1, "#3": 0.2 });
	assert.equal(traceOf("#5221=0\n#1=#5221").status, "ready", "set to zero is known");
});

test("a program reads the offsets entered for the machine", () => {
	configurationValues.set(MACHINES, [{ ...base, id: "shop", label: "Shop", machineMode: "mill", workOffsets: { G54: { x: -300, y: -200 } } }]);
	configurationValues.set(DEFAULT_MACHINE, "shop");
	const result = traceOf("#1=#5221\n#2=#5222\n#3=#5223\n#4=#5241\n#5221=#5221-1.\n#5=#5221");
	const values = Object.fromEntries(result.executionEntries.flatMap(entry => entry.assignments).map(item => [item.macro, item.resolvedValue]));
	assert.deepEqual([values["#1"], values["#2"], values["#5"]], [-300, -200, -301]);
	assert.deepEqual([values["#3"], values["#4"]], [null, null], "zero is also what wasn't entered");
	assert.deepEqual(getAssumedMacros(result), { zero: [], empty: ["#5223", "#5241"] });
});

test("an offset nobody gave is empty and marked as assumed; setting one isn't reading it", () => {
	assert.deepEqual(getAssumedMacros(traceOf("#1=#5221+#5201\nM30")), { zero: [], empty: ["#5221", "#5201"] });
	assert.deepEqual(getAssumedMacros(traceOf("#5221=10.\n#[5222]=5.\n#100=5241\n#[#100+1]=5.\nM30")), { zero: [], empty: [] });
	assert.deepEqual(getAssumedMacros(traceOf("#5221=#5221+1.\nM30")), { zero: [], empty: ["#5221"] });
	assert.deepEqual(readsOf("(#5221 [@-50.000])\n#1=#5221\n#5221=#5221-1.\n#2=#5221"), { "#1": -50, "#2": -51 }, "a header comment can give it");
});

test("indirect, named and conditional writes", () => {
	assert.deepEqual(endsOf("#1=2\n#[5201+20*#1]=8.\nG55 G0 X0"), [[8, 0, 0]]);
	assert.deepEqual(endsOf("(#5221=G54X)\n#G54X=8.\nG54 G0 X0"), [[8, 0, 0]]);
	const run = source => {
		const document = makeDocument(source);
		return analyzeVisionRange(document, undefined, { ...MILL, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }).rows.filter(row => row.type === "motion").map(row => row.points.at(-1).x);
	};
	assert.deepEqual(run("#1=1\nIF[#1EQ1]THEN #5221=8.\nIF[#1EQ2]THEN #5221=9.\nG54 G0 X0"), [8]);
	assert.deepEqual(run("#1=0\nWHILE[#1LT3]DO1\n#5221=#1*10.\nG54 G0 X1.\n#1=#1+1\nEND1"), [1, 11, 21]);
	assert.deepEqual(run("O1\nG65 P2 X8.\nG54 G0 X0\nM30\nO2\n#5221=#24\nM99"), [8], "in a macro program");
});

test("reports, hovers and checks agree", () => {
	const source = "G90 G54 G0 X0\n#5221=100.\nG0 X0\nG55 X#5221\nM30";
	const document = makeDocument(source);
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true, recordPath: true });
	const vision = rowsOf(source).filter(row => row.type === "motion");
	assert.deepEqual(vision.map(row => row.distance), [0, 100, 0]);
	for (const options of [MILL, { ...MILL, executionTrace }]) {
		const seconds = analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.instruction === "G0").map(row => row.timeSeconds);
		assert.ok(Math.abs(seconds[0] - 0.6) < 1e-9, `100 mm at 10000: ${seconds}`);
	}
	const path = executionTrace.executionPath;
	for (const execution of [undefined, { path, step: 2, readStep: getPathStep }]) assert.equal(estimateMotionAtLine(document, 2, { code: 0 }, MILL, execution).distance, 100);
	assert.equal(getMacroValueAtLine(document, 3, "#5221", MILL), 100);
	assert.equal(getMacroValueAtLine(document, 3, "#5221", MILL, { path, step: 3, readStep: getPathStep }), 100);
	// The arc is only right with the position the offset leaves.
	const arcs = text => {
		const check = createMotionCheck(makeDocument(text), MILL, { arcs: true });
		text.split("\n").forEach((line, index) => check.visitLine(index, line));
		return [...check.finish().arcs.values()].map(arc => arc.validation.valid);
	};
	assert.deepEqual(arcs("G17 G54 G0 X10. Y0\n#5221=10.\nG2 X20. Y0 I10. J0 F100."), [true]);
	assert.deepEqual(arcs("G17 G54 G0 X10. Y0\nG2 X20. Y0 I10. J0 F100."), [false]);
});

test("G52 and G92 don't change what the offsets read, and G10 doesn't cancel them", () => {
	assert.deepEqual(readsOf("#5221=100.\nG52 X10.\n#1=#5221\n#5221=200.\n#2=#5221"), { "#1": 100, "#2": 200 });
	assert.deepEqual(endsOf("G52 X10.\n#5221=200.\nG54 G0 X0\nG52 X0\nX0"), [[210, 0, 0], [200, 0, 0]]);
	assert.deepEqual(endsOf("G52 X10.\nG10 L2 P1 X200.\nG54 G0 X0"), [[210, 0, 0]]);
	assert.deepEqual(readsOf("G54 G0 X50.\nG92 X0\n#5221=5.\n#1=#5221\n#2=#5001"), { "#1": 5, "#2": -5 });
	assert.deepEqual(readsOf("G52 X10.\nG54 G0 X1.\nG55\n#1=#5001"), { "#1": null }, "a shift doesn't say where the frames are");
});

test("a value KAIJU can't work out isn't applied, and the offset is unknown after it", () => {
	const document = makeDocument("#5221=10.\n#5221=#500\n#1=#5221\nG54 G0 X0");
	const rows = analyzeVisionRange(document, undefined, MILL).rows;
	assert.deepEqual(rows.filter(row => row.markerKind === "workOffset").map(row => row.warnings), [[], ["#5221 was not applied: its value couldn't be resolved."]]);
	assert.ok(Number.isNaN(getMacroValueAtLine(document, 2, "#1", MILL)));
	assert.match(writesOf("#5221=#0\nG54 G0 X0")[0].warnings[0], /its value is empty/);
	assert.deepEqual(readsOf("#5221=10.\n#5221=#0\n#1=#5221"), { "#1": null });
});

test("axes KAIJU doesn't follow keep their value but move nothing", () => {
	assert.match(writesOf("#5224=90.\nG54 G0 X0")[0].warnings[0], /#5224 was not applied: KAIJU only follows the offsets of X, Y, Z\./);
	assert.deepEqual(readsOf("#1=#5224\n#5224=90.\n#2=#5224"), { "#1": null, "#2": 90 });
});

test("on a lathe the first two are X and Z", () => {
	configurationValues.set("kaijuNC.chronoblade.machineMode", "latheDiameter");
	assert.deepEqual(writesOf("#5221=10. #5222=20.\nG54 G0 X0 Z0", LATHE).map(row => row.instruction), ["#5221 writes G54 X10.000, #5222 writes G54 Z20.000"]);
	assert.deepEqual(readsOf("#5222=20.\nG54 G0 Z5.\n#1=#5222\n#2=#5002"), { "#1": 20, "#2": 5 });
});

test("offsets are shown with the decimals asked for", () => {
	const shown = decimals => rowsOf("G54 G0 X1.\n#5221=-11.6469\nG52 X.0005\nG92 X2.0625\nM30", { ...MILL, humanFormat: { minimumDecimalPlaces: decimals, maximumDecimalPlaces: decimals } })
		.filter(row => row.type !== "motion").map(row => row.instruction).join(" | ");
	assert.match(shown(4), /G54 X-11\.6469 \| G52 shifts work frames X\+0\.0005 \| G92 shifts work frames X[+-]\d+\.\d{4}(?!\d)/);
	assert.match(shown(3), /G54 X-11\.647 \|/);
});

test("only these numbers are offsets", () => {
	assert.deepEqual(writesOf("#5200=1. #5209=1. #5211=1. #5220=1. #5230=1. #5339=1. #5341=1. #7001=1.\nG54 G0 X1."), []);
	assert.deepEqual(getAssumedMacros(traceOf("#5220=1.\n#1=#5220\n#2=#5231")), { zero: ["#5231"], empty: [] });
});

test("Decomposition keeps an offset in the code", async () => {
	const { text } = await decomposeDocument(makeDocument("#1=2\n#5221=-20.\n#[5201+20*#1]=#5221*2\nG54 G0 X[#1]\nM30"), { promptForUnknownMacros: false });
	assert.match(text, /^#5221 = -20\.000$/m);
	assert.match(text, /^#5241 = -40\.000$/m);
	assert.doesNotMatch(text, /^#1 ?=/m);
	const [move] = endsOf(text.replace(/\(.*\)/g, ""));
	assert.deepEqual(move, [-18, 0, 0], "and the flat program moves the same");
});
