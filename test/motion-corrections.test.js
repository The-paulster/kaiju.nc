const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");

const mill = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 96, defaultFeedMode: "perMinute", referenceFrame: "G53", rapidRate: 6000 };
const offsets = { G54: { x: -200, y: -150, z: -300 } };
const close = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const motionRows = (source, options = mill) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows.filter(row => row.type === "motion");

test.beforeEach(() => {
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });
});

test("an R arc a hair short of a semicircle (rounded CAM output) is drawn as a semicircle", () => {
	for (const end of ["10.", "10.0001", "10.0009"]) {
		const arc = motionRows(`G90 G17 G0 X0. Y0. Z0.\nG2 X${end} Y0. R5. F100.`).find(row => row.lineNumber === 2);
		close(arc.distance, Math.PI * Number(end) / 2, 0.01);
		const middle = arc.points[Math.floor(arc.points.length / 2)];
		close(middle.y, Number(end) / 2, 0.01);
		assert.deepEqual(arc.warnings, [], `X${end}`);
	}
});

test("an arc that can't be built says so instead of silently becoming a line", () => {
	const arc = motionRows("G90 G17 G0 X0. Y0. Z0.\nG2 X10.1 Y0. R5. F100.").find(row => row.lineNumber === 2);
	assert.equal(arc.points.length, 2);
	assert.match(arc.warnings.join(" "), /can't be drawn as programmed.*straight line/);
});

test("arcs are sampled even when no sample count is given", () => {
	const arc = motionRows("G90 G17 G0 X0 Y10 Z0\nG2 X10 Y0 I0 J-10 F100", { machineMode: "mill", gCodeDialectId: "fanucIso" }).find(row => row.lineNumber === 2);
	assert.ok(arc.points.length > 8);
	close(arc.distance, Math.PI * 5, 0.01);
});

test("G28 goes through the intermediate point to machine zero on the named axes", () => {
	const options = { ...mill, workOffsets: offsets };
	const home = motionRows("G90 G54 G0 X0. Y0. Z5.\nG91 G28 Z0.\nG90 G0 X20.", options);
	assert.equal(home.length, 2, "G91 G28 Z0. has no intermediate leg");
	assert.equal(home[0].instruction, "G28 to machine zero");
	close(home[0].points.at(-1).z, 0);
	close(home[0].distance, 295);
	close(home[1].points[0].z, 0, 1e-9);

	const via = motionRows("G90 G54 G0 X0. Y0. Z5.\nG91 G28 Z10.", options);
	assert.deepEqual(via.map(row => row.referenceReturn), ["intermediate", "home"]);
	close(via[0].points.at(-1).z, -285);
	close(via[1].points.at(-1).z, 0);

	const absolute = motionRows("G90 G54 G0 X0. Y0. Z5.\nG28 X10. Y10. Z50.", options);
	assert.deepEqual([absolute[0].points.at(-1).x, absolute[0].points.at(-1).y, absolute[0].points.at(-1).z], [-190, -140, -250]);
	assert.deepEqual([absolute[1].points.at(-1).x, absolute[1].points.at(-1).y, absolute[1].points.at(-1).z], [0, 0, 0]);
});

test("G28 without axes doesn't move, and G28 as the first move sets a known home", () => {
	const options = { ...mill, workOffsets: offsets };
	assert.deepEqual(motionRows("G90 G54 G0 X0. Y0. Z5.\nG28\nG1 X5. F100.", options).map(row => row.lineNumber), [3]);
	const first = motionRows("G91 G28 Z0.\nG90 G54 G0 X10. Y10.", options);
	assert.deepEqual(first.map(row => row.lineNumber), [2], "the leg from an unknown start isn't drawn");
	close(first[0].points[0].z, 0, 1e-9);
});

test("lathe G28 U0. W0. homes X and Z, and Chronoblade times both legs", () => {
	const lathe = { ...mill, machineMode: "lathe", xAxisMode: "diameter", workOffsets: { G54: { x: 0, z: -400 } } };
	const rows = motionRows("G18 G90 G54 G0 X40. Z2.\nG28 U0. W0.\nG0 X50. Z5.", lathe);
	const home = rows.find(row => row.referenceReturn === "home");
	close(home.points.at(-1).x, 0);
	close(home.points.at(-1).z, 0);
	const report = motion.analyzeChronobladeRange(makeDocument("G90 G54 G0 X0. Y0. Z5.\nG91 G28 Z10."), undefined, { ...mill, workOffsets: offsets });
	const legs = report.rows.filter(row => /^G28/.test(row.instruction));
	assert.equal(legs.length, 2);
	close(legs.reduce((sum, row) => sum + row.timeSeconds, 0), 295 / 6000 * 60, 1e-6);
	// Reference-return legs are rapids: never cutting time or distance.
	assert.equal(report.summary.cuttingDistance, 0);
	assert.equal(report.summary.cuttingTimeSeconds, 0);
	close(report.summary.rapidTimeSeconds, 295 / 6000 * 60, 1e-6);
});

async function diagnostics(source, mode = "mill") {
	const document = makeDocument(source, { uri: `corrections-${Math.random()}.nc` });
	await machine.setMachineMode(document, mode);
	await machine.setGCodeDialect(document, "fanucIso");
	let warnings = [];
	updateDiagnostics(document, { set(_uri, values) { warnings = values; }, delete() {} });
	return warnings;
}

test("the rapid-feed caution follows the block's effective motion code", async () => {
	assert.deepEqual((await diagnostics("G0 G1 X10. F100.")).map(warning => warning.code), ["multipleMotionCodes"]);
	assert.deepEqual((await diagnostics("G1 G0 X20. F100.")).map(warning => warning.code), ["multipleMotionCodes", "rapidFeed"]);
	assert.deepEqual((await diagnostics("G0 X10. F100.")).map(warning => warning.code), ["rapidFeed"]);
	assert.match((await diagnostics("G0 G1 X10. F100."))[0].message, /uses the last one, G1/);
});

const format = async (source, mode = "mill") => {
	const document = makeDocument(source, { uri: `format-${Math.random()}.nc` });
	await machine.setMachineMode(document, mode);
	return formatDocumentText(source, getFormattingOptions(document, { decimalPlaces: 3, addMissingDecimal: true }));
};

test("canned-cycle repeat counts (K) are whole numbers; other K words still need decimals", async () => {
	assert.deepEqual(await diagnostics("G99 G81 X5. Y5. Z-10. R2. F100. K3"), []);
	assert.match((await diagnostics("G1 I5. J0. K1")).map(warning => warning.message).join(), /"K1" is missing a decimal/);
	assert.match((await diagnostics("G76 X17.8 Z-25. K1 D350 F2.", "latheDiameter")).map(warning => warning.message).join(), /"K1" is missing a decimal/);
	assert.equal(await format("G99 G81 X5 Y5 Z-10 R2 F100 K3"), "G99 G81 X5.000 Y5.000 Z-10.000 R2.000 F100.000 K3");
	assert.equal(await format("G1 I5 J0 K1"), "G01 I5.000 J0.000 K1.000");
	assert.match(await format("G76 X17.8 Z-25. K1 D350 F2.", "latheDiameter"), /K1\.000/);
});

test("packed words are asked for a decimal point as spaced ones are, and zeros never", async () => {
	const decimals = async source => (await diagnostics(source)).filter(warning => /missing a decimal/.test(warning.message)).map(warning => /"([^"]+)"/.exec(warning.message)[1]);
	assert.deepEqual(await decimals("G21G90\nG0X100Y20\nG1Z-5F100\nN10X50\nM30"), ["X100", "Y20", "Z-5", "F100", "X50"]);
	assert.deepEqual(await decimals("G0X[#1+5]\nIF[#1EQ5]THENX50"), ["5", "X50"]);
	assert.deepEqual(await decimals("G0 X0 Y0 Z-0\nG28U0W0\nG0X00\nG1 X[#1+0]"), []);
	// No words: comments, printed text, names, functions, operators and counts.
	assert.deepEqual(await decimals("(G0X100)\nDPRNT[X100]\n#t5x10=5\nG0X#t5x10\n#1=FIX[5]\nIF[#1EQ5]GOTO10\nN10G83X10.Z-5.R1.Q2.K3F100.\nG80\nM98P1000L2\nG0X100.Y.5"), []);
});

test("M02 marks the end of a program as M30 does", () => {
	const last = (source) => motion.analyzeVisionRange(makeDocument(`G90 G0 X0. Y0. Z0.\nG1 X5. F100.\n${source}`), undefined, mill).rows.at(-1);
	for (const [code, label] of [["M30", "M30"], ["M02", "M02"], ["M2", "M02"]]) {
		const row = last(code);
		assert.deepEqual([row.instruction, row.markerKind, row.markerClass], [label, "programEnd", "endpoint endpoint-program-end"], code);
	}
	assert.equal(last("G0 X9. M2").markerKind, "programEnd", "on a move too");
	assert.notEqual(last("M20").markerKind, "programEnd");
});

test("a repeat count on a line that only gives the next hole is a whole number too", async () => {
	const decimals = async (source, mode) => (await diagnostics(source, mode)).filter(warning => /missing a decimal/.test(warning.message)).map(warning => [warning.range.start.line + 1, /"([^"]+)"/.exec(warning.message)[1]]);
	const grid = "G91 G81 X10. Y0. Z-5. R2. F100. K5\nY10. K2\nX-10. K[#1+1]\nN5 G99 X10. K0\nG80\nM30";
	assert.deepEqual(await decimals(grid), []);
	assert.equal(await format(grid), "G91 G81 X10.000 Y0.000 Z-5.000 R2.000 F100.000 K5\nY10.000 K2\nX-10.000 K[#1 + 1]\nN5 G99 X10.000 K0\nG80\nM30");
	assert.equal(await format("G84 X1. Z-10. R2. F500. J2\nX2. J3"), "G84 X1.000 Z-10.000 R2.000 F500.000 J2\nX2.000 J3");
	// Not counts: an arc's centre, a macro call's argument, and a line after the cycle.
	for (const end of ["G80", "G1", "G80\nG2 X5. R2."]) assert.deepEqual((await decimals(`G81 X1. Z-5. R2. F100.\n${end}\nX2. K2`)).map(([, text]) => text), ["K2"], end);
	assert.deepEqual(await decimals("G81 X1. Z-5. R2. F100.\nG18 G2 X5. K2"), [[2, "K2"]]);
	assert.deepEqual(await decimals("G81 X1. Z-5. R2. F100.\nG65 P9000 X1. K2\nX2. K2"), [[2, "K2"]]);
	assert.deepEqual(await decimals("G81 X1. Z-5. R2. F100.\nX2 K2"), [[2, "X2"]], "the position still needs one");
});

test("K repeats a lathe's drilling cycles too, but is the smallest peck beside I or J", async () => {
	const decimals = async source => (await diagnostics(source, "latheDiameter")).filter(warning => /missing a decimal/.test(warning.message)).map(warning => [warning.range.start.line + 1, /"([^"]+)"/.exec(warning.message)[1]]);
	for (const code of ["G83 X20. C0. Z-20. Q5000", "G84 Z-20.", "G85 Z-20.", "G87 X10. Q5000", "G88 X10.", "G89 X10."]) {
		const source = `${code} R2. F.1 K3\nC90. K2\nG80`;
		assert.deepEqual(await decimals(source), [], code);
		assert.match(await format(source, "latheDiameter"), / K3\nC90\.000 K2\nG80$/, code);
	}
	// Haas: G83 I5. J1. K2. pecks 5, then 1 less each time, down to 2.
	assert.deepEqual(await decimals("G83 Z-20. R2. F.1 I5. J1. K2"), [[1, "K2"]]);
	assert.match(await format("G83 Z-20. R2. F.1 I5. J1. K2", "latheDiameter"), / K2\.000$/);
	assert.deepEqual(await decimals("G83 Z-20. R2. F.1\nG80\nG2 X5. Z-1. K2"), [[3, "K2"]], "a centre after the cycle");
	assert.deepEqual(await decimals("G76 X17.8 Z-25. K1 D350 F2."), [[1, "K1"]], "a thread's height");
});

test("pass counts, thread angles, tap retract speeds and offset numbers stay as written", async () => {
	const kept = async (mode, source, expected) => {
		assert.equal(await format(source, mode), expected);
		assert.deepEqual((await diagnostics(source, mode)).filter(warning => /missing a decimal/.test(warning.message)), [], source);
	};
	await kept("latheDiameter", "G76 P011060 Q100 R200", "G76 P011060 Q100 R200");
	await kept("latheDiameter", "G73 U14. W14. R3", "G73 U14.000 W14.000 R3");
	await kept("latheDiameter", "G76 X17.8 Z-25. K1.2 D350 F2. A60", "G76 X17.800 Z-25.000 K1.200 D350 F2.000 A60");
	await kept("mill", "G98 G84 X1. Z-10. R2. F500. J2", "G98 G84 X1.000 Z-10.000 R2.000 F500.000 J2");
	await kept("mill", "G74 Z-10. R2. F500. J2 K3", "G74 Z-10.000 R2.000 F500.000 J2 K3");
	await kept("mill", "G05.1 Q1 R5", "G05.1 Q1 R5");
	await kept("mill", "G49 H0", "G49 H0");
	await kept("mill", "G91 G28 Z0. G49 H00", "G91 G28 Z0.000 G49 H00");
	await kept("mill", "G37 Z-200. H08", "G37 Z-200.000 H08");
	await kept("mill", "G43 Z1.\nH1", "G43 Z1.000\nH1");
	await kept("mill", "G0 H1 G43 Z1.", "G00 H1 G43 Z1.000");
	assert.equal(await format("G43 H1 G65 P9023 H2 A1."), "G43 H1 G65 P9023 H2.000 A1.000", "an argument of a macro call isn't an offset");
});

test("the same letters still get decimals where they are distances", async () => {
	assert.equal(await format("G76 P011060 Q100 R0.2", "latheDiameter"), "G76 P011060 Q100 R0.200", "an allowance written with a decimal point");
	assert.equal(await format("G76 X17.8 Z-25. R-1 P1200 Q350 F2.", "latheDiameter"), "G76 X17.800 Z-25.000 R-1.000 P1200 Q350 F2.000", "the taper of the second block");
	assert.equal(await format("G73 P10 Q20 U1 W.1 F.3", "latheDiameter"), "G73 P10 Q20 U1.000 W0.100 F0.300");
	assert.equal(await format("G71 U2 R1", "latheDiameter"), "G71 U2.000 R1.000", "the retract of a roughing cycle");
	assert.equal(await format("G01 H90 A1", "latheDiameter"), "G01 H90.000 A1.000");
	for (const code of ["G73", "G76"]) {
		assert.equal(await format(`${code} Z-10 R2 Q3 F100`), `${code} Z-10.000 R2.000 Q3 F100.000`, "R is a plane on a mill");
		assert.match((await diagnostics(`${code} Z-10. R2 F100.`)).map(warning => warning.message).join(), /"R2" is missing a decimal/);
	}
	assert.match((await diagnostics("G2 X10. Y0. R5 F100.")).map(warning => warning.message).join(), /"R5" is missing a decimal/);
});

test("moves made while cutter or nose radius compensation is on say the programmed path is drawn", () => {
	const rows = motionRows("G17 G90 G94\nG0 X0 Y0 Z0\nG41 D1 G1 X10. F100.\nY10.\nG40 G1 X20.\nM30");
	assert.deepEqual(rows.map(row => (row.warnings || []).some(text => /G41 cutter compensation is on: the programmed path is drawn, not the tool centre/.test(text))), [true, true, false],
		"on from the G41 block until G40");
	const lathe = motionRows("G18 G90\nG0 X20. Z2.\nG42 G1 Z-10. F0.2\nX30.\nG40 G0 X50.\nM30", { ...mill, machineMode: "latheDiameter", defaultFeedMode: "perRev", rpm: 1000 });
	assert.equal(lathe.length, 3, "the first move, from an unknown start, isn't drawn");
	assert.match(lathe[0].warnings.join(" "), /G42 nose radius compensation is on: the programmed path is drawn, not the tool nose centre/);
	assert.ok(!lathe[2].warnings.some(text => /compensation is on/.test(text)), "G40 turns it off");
	const geometry = motionRows("G17 G90 G0 X0 Y0 Z0\nG41 D1 G1 X10. F100.").at(-1);
	assert.deepEqual([geometry.points.at(-1).x, geometry.points.at(-1).y], [10, 0], "the drawn path itself is unchanged");
});

test("a caller that leaves out the feed mode gets the machine type's usual default", () => {
	const source = "G17 G90\nG0 X0 Y0 Z0\nG1 X10. F100.\nM30";
	const row = options => motion.analyzeVisionRange(makeDocument(source), undefined, { gCodeDialectId: "fanucIso", rapidRate: 1000, ...options }).rows.find(candidate => candidate.lineNumber === 3);
	assert.equal(row({ machineMode: "mill" }).timeSeconds, 6, "a mill feeds per minute");
	assert.ok(Number.isNaN(row({ machineMode: "latheDiameter" }).timeSeconds), "a lathe feeds per revolution, with no spindle speed here");
	assert.ok(Number.isNaN(row({ machineMode: "mill", defaultFeedMode: "perRev" }).timeSeconds), "an explicit setting still wins");
	const status = motion.getModalStateAtLine(makeDocument(source), 2, { machineMode: "mill", gCodeDialectId: "fanucIso" });
	assert.equal(status.feedMode, "perMinute", "the bottom bar agrees");
});

test("G90.1 absolute arc centres are followed where the machine's codes bind them", () => {
	const made = machine.makeMachineFromPreset("fanuc-mill", { existingIds: new Set() });
	const codesId = machine.getMachineCodes({ ...made.machine, bindings: { mill: { "arc.centerAbsolute": { code: 90.1 }, "arc.centerIncremental": { code: 91.1 } } } }).id;
	{
		const source = "G17 G90 G94 G90.1\nG0 X10. Y0 Z0\nG2 X20. Y10. I20. J0 F100.\nG91.1\nG2 X30. Y0 I0 J-10.\nM30";
		const absolute = motionRows(source, { ...mill, gCodeDialectId: codesId });
		for (const row of absolute) {
			close(row.distance, Math.PI * 5, 0.01); // a sampled quarter circle of R10
			assert.ok(!row.warnings.some(text => /Illegal arc/.test(text)), `line ${row.lineNumber} is a legal quarter circle`);
		}
		const status = motion.getModalStateAtLine(makeDocument(source), 2, { ...mill, gCodeDialectId: codesId });
		assert.equal(status.modalGroups.find(group => group.key === "arcCenterMode").code, "G90.1", "the bottom bar shows the mode");
		const fanuc = motionRows(source);
		assert.match(fanuc[0].warnings.join(" "), /Illegal arc/, "FANUC tables don't bind G90.1, so the arc is read as offsets and flagged");
	}
});

test("a full circle stays one when its start was reached by steps that don't add up exactly", () => {
	const stepped = "G17 G90 G94\nG0 X0 Y0 Z0\nG91 G1 X10.1 F100.\nX10.1\nX10.1\nG90 ";
	const circle = motionRows(`${stepped}G2 X30.3 Y0 J-5.`).at(-1);
	close(circle.distance, Math.PI * 10, 0.01);
	close(circle.timeSeconds, Math.PI * 6, 0.01);
	const byRadius = motionRows(`${stepped}G2 X30.3 Y0 R5.`).at(-1);
	assert.equal(byRadius.points.length, 2, "R can't give a full circle");
	assert.match(byRadius.warnings.join(" "), /can't be drawn as programmed/);
});

test("a centre on its own under a modal G2 or G3 is the circle again", () => {
	const start = "G17 G90 G94\nG0 X10. Y0 Z0\nG3 I-10. J0 F200.\n";
	for (const block of ["I-10. J0", "N5 I-10.", "G91 I-10."]) {
		const row = motionRows(start + block).find(item => item.lineNumber === 4);
		assert.equal(row.instruction, "G3", block);
		close(row.distance, Math.PI * 20, 0.05);
	}
	assert.equal(motion.analyzeArcsInDocument(makeDocument(`${start}I-10. J0`), mill).get(3).validation.valid, true, "Alert checks it");
	// I, J and K here are another code's, or no centre in this plane.
	for (const block of ["G13 I5. D1", "G43.5 H1 I0 J0 K1.", "R5.", "K5.", "G4 P100"]) {
		assert.ok(!motionRows(start + block).some(item => item.lineNumber === 4), block);
	}
	assert.ok(!motionRows(`${start}G1 X5.\nI-10.`).some(item => item.lineNumber === 5), "not under G1");
});

test("an arc isn't called illegal from a start that isn't certain", () => {
	const top = "G21 G17 G90 G94 G54\nG0 X0. Y0. Z5.\n";
	const last = (source, isTraced) => {
		const document = makeDocument(top + source), target = document.lineCount - 1;
		const options = isTraced ? { ...mill, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true, includeDecompositionData: true }) } : mill;
		const warnings = [motion.analyzeVisionRange, motion.analyzeChronobladeRange].map(analyze => analyze(document, undefined, options).rows.findLast(row => /^G0?[23]$/.test(row.instruction)).warnings.join(" "));
		assert.equal(warnings[0], warnings[1]);
		if (!isTraced && /G2/.test(document.lineAt(target).text)) assert.equal(motion.estimateMotionAtLine(document, target, { code: 2 }, mill).warnings.join(" "), warnings[0], "the hover says the same");
		return warnings[0];
	};
	const arc = "G2 X15. Y0. I5. J0. F100.";
	const written = /^This arc doesn't fit the start it's drawn from, but X and Y there aren't certain: as written, jumps, loops and calls aren't followed\. Trace shows where it starts\.$/;
	for (const before of ["M98 P100", "G65 P100 A1.", "GOTO 5\nG1 X40. F100.\nN5", "GOTO 5\nX40. F100.\nN0005", "GOTO #1\nX40. F100.\nN5", "#1=0\nWHILE [#1 LT 5] DO1\nG91 G1 X1. F100.\n#1=#1+1\nEND1\nG90", "M30\nO100", "IF [#1 EQ 1] THEN\nG1 X6.\nELSE"]) {
		assert.match(last(`${before}${/N0*5$/.test(before) ? " " : "\n"}${arc}`), written, before);
	}
	assert.match(last("M98 P100\nG2 X15. Y0. R5. F100."), /aren't certain.*It's shown as a straight line\.$/);
	assert.match(last("M98 P100\nG1 Y1. F100.\nG2 X15. Y0. I5. J0."), /but X there isn't certain/, "Y was given since");
	const unset = /^This arc doesn't fit the start it's drawn from, but X there isn't certain: a value before it couldn't be worked out\.$/;
	assert.match(last(`G1 X#500 F100.\n${arc}`), unset);
	assert.match(last(`G1 X#500 F100.\nG91 X1.\nG90 ${arc}`), unset, "a step from there");
	assert.match(last(`G1 X#500 F100.\n${arc}\nM30`, true), unset, "with Trace");

	const alarm = /The control would alarm\.$/;
	for (const before of ["G1 X1. F100.", "M98 P100\nG1 X1. Y0. F100.", "GOTO 5\nX40. F100.\nN5 X1. Y0.", "GOTO 5\nN5\nG0 X1. Y0.\nN50", "G1 X#500 F100.\nX1.", "G1 Z#500 F100."]) assert.match(last(`${before}\n${arc}`), alarm, before);
	assert.match(last(`M98 P100\nG2 X15. Y0. I5. R5. F100.`), /both R and I/, "wrong wherever it starts");
	assert.match(last(`M98 P100\n${arc}\nM30\nO100\nM99`, true), alarm, "Trace knows the start");
	assert.equal(last(`M98 P100\n${arc}\nM30\nO100\nG1 X5. F100.\nM99`, true), "");
});

test("a G53 inside a drilling cycle is a move, not a hole, and leaves the cycle's depth", () => {
	const top = "G21 G17 G90 G94 G54\nG0 X0. Y0. Z5.\n";
	const rows = source => [motion.analyzeVisionRange, motion.analyzeChronobladeRange].map(analyze => analyze(makeDocument(top + source), undefined, mill).rows.filter(row => row.type === "motion" && row.lineNumber > 3));
	const [vision, chronoblade] = rows("G81 X10. Y0. Z-5. R2. F100.\nG53 Z0.\nG53 X0. Y0.\nX30.\nG80");
	assert.deepEqual(vision.map(row => row.timeSeconds), chronoblade.map(row => row.timeSeconds));
	const machineMoves = vision.filter(row => row.lineNumber < 6);
	assert.deepEqual(machineMoves.map(row => [row.lineNumber, row.motionCode, row.cycleId]), [[4, 0, undefined], [5, 0, undefined]]);
	for (const row of machineMoves) assert.match(row.warnings.join(), /^G81 is still on\. KAIJU draws this as a move without a hole, but doesn't know what the control does with it: put G80 before it\./);
	const hole = vision.filter(row => row.lineNumber === 6);
	assert.deepEqual([hole.at(-1).cycleInstruction, Math.min(...hole.map(row => row.end.z)), hole.at(-1).end.x], ["G81", -5, 30], "the next hole is as deep as the first");
	assert.ok(!rows("G81 X10. Y0. Z-5. R2. F100.\nG80\nG53 Z0.\nX3.")[0].some(row => /still on/.test(row.warnings.join())));
	const lathe = motion.analyzeVisionRange(makeDocument("G54\nG0 X20. Z5.\nG83 Z-20. R2. Q5000 F.1\nG53 X0. Z0."), undefined, { ...mill, machineMode: "latheDiameter", xAxisMode: "diameter" }).rows.filter(row => row.type === "motion");
	assert.match(lathe.at(-1).warnings.join(), /^G83 is still on/);
});

test("a G53 without a motion code is a rapid, and what was on is back after it", () => {
	const start = "G21 G17 G90 G94\nG0 X0. Y0. Z5.\n";
	const report = block => {
		const document = makeDocument(start + block);
		const [vision, chronoblade] = [motion.analyzeVisionRange, motion.analyzeChronobladeRange].map(analyze => analyze(document, undefined, mill).rows.filter(row => row.type === "motion" && row.lineNumber > 3));
		assert.deepEqual(vision.map(row => row.timeSeconds), chronoblade.map(row => row.timeSeconds), block);
		return chronoblade.map(row => [row.instruction, row.timeSeconds]);
	};
	assert.deepEqual(report("G1 X10. F100.\nG53 Z105.\nX20."), [["G0", 1], ["G1", 6]]);
	assert.deepEqual(report("G2 X10. Y0. R5. F100.\nG53 Z105.\nG1 X20."), [["G0", 1], ["G1", 6]]);
	assert.deepEqual(report("G1 X10. F100.\nG53 G1 Z15."), [["G1", 6]], "its own G1 is kept");
	const source = `${start}M3 S500\nG2 X10. Y0. R5. F100.\nM5\nG53 Z0.\nX0. R5.`;
	const check = motion.createMotionCheck(makeDocument(source), { ...mill, safety: { warnMillSpindleStopped: true } }, { arcs: true, safety: true });
	source.split("\n").forEach((line, index) => check.visitLine(index, line));
	const { arcs, safetyFindings } = check.finish();
	assert.deepEqual([...arcs].map(([line, arc]) => [line + 1, arc.validation.valid]), [[4, true], [7, true]], "it is no arc");
	assert.deepEqual(safetyFindings.map(finding => finding.lineNumber + 1), [7], "and no cut: the arc after it is");
});

test("a move to where the tool already is takes no time, unless that isn't certain", () => {
	const report = (source, options = mill) => motion.analyzeChronobladeRange(makeDocument(source), undefined, options);
	const still = report("G17 G90 G94\nG0 X10. Y0 Z5.\nG0 X10. Y0\nG1 Z5. F100.\nG1 Z-5.");
	assert.deepEqual(still.rows.filter(row => row.type === "motion").map(row => [row.timeSeconds, row.warnings]), [[0, ["Move distance is zero."]], [0, ["Move distance is zero."]], [6, []]]);
	assert.equal(still.summary.unknownTimeRows, 0);
	const start = "G17 G90 G94\nG0 X10. Y0\n";
	const time = (block, options) => report(start + block, options).rows.at(-1).timeSeconds;
	assert.ok(Number.isNaN(time("G0 X#500")), "X isn't known");
	assert.ok(Number.isNaN(time("G1 X#500 F100.")));
	assert.ok(Number.isNaN(time("G0 Z0")), "where Z was isn't known");
	assert.equal(time("G93 G1 X10. F2."), 30, "F is the block's time");
	const lathe = { ...mill, machineMode: "latheDiameter", xAxisMode: "diameter" };
	assert.ok(Number.isNaN(report("G0 X0 Z5. C0\nG0 C90.", lathe).rows.at(-1).timeSeconds), "C turns");
	assert.doesNotMatch(report(`${start}G0 X#500`).rows.at(-1).warnings.join(), /Rapid rate/, "the rate is known");
	assert.match(report(`${start}G0 X20.`, { ...mill, rapidRate: 0 }).rows.at(-1).warnings.join(), /Rapid rate is unknown or zero/);
});

test("an arc with an unknown radius or centre is unknown, not illegal", () => {
	for (const word of ["R#500", "I#500", "I5. J#500"]) {
		const arc = motionRows(`G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 ${word} F100.`).at(-1);
		assert.ok(Number.isNaN(arc.distance) && Number.isNaN(arc.timeSeconds), word);
		assert.deepEqual(arc.warnings, [`Could not resolve ${word.split(" ").at(-1)}.`, "This arc's radius or centre isn't known, so it's shown as a straight line."], word);
	}
	const drawn = motionRows("G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 I5. K#500 F100.").at(-1);
	close(drawn.distance, Math.PI * 5, 0.01);
	assert.deepEqual(drawn.warnings, ["Could not resolve K#500."], "K isn't used in G17");
	assert.equal(motionRows("G17 G90 G94\nG0 X0 Y0 Z0\nG93 G2 X10. Y0 R#500 F2.").at(-1).timeSeconds, 30, "F is the block's time");
	assert.match(motionRows("G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 R2. F100.").at(-1).warnings.join(), /The control would alarm/);
	const cylinder = motionRows("G98 S1000 M13\nM45\nG0 X40. Z0 C0\nG18\nG7.1 C20.\nG2 Z-10. C20. R#500 F100.", { ...mill, machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "dmgMori" }).at(-1);
	assert.ok(Number.isNaN(cylinder.timeSeconds));
	assert.match(cylinder.warnings.join(), /^Could not resolve R#500\.,This arc's radius or centre isn't known/);
});

test("lathe centre offsets are radius values, even when X is a diameter", () => {
	const lathe = { ...mill, machineMode: "latheDiameter", xAxisMode: "diameter", defaultFeedMode: "perRev" };
	const arc = text => motionRows(`G18 G99\nG0 X20. Z0\n${text} F0.2\nM30`, lathe)[0];
	const byOffset = arc("G2 X40. Z-10. I10. K0");
	const byRadius = arc("G2 X40. Z-10. R10.");
	close(byOffset.distance, byRadius.distance, 1e-6);
	assert.ok(!byOffset.warnings.some(text => /Illegal arc/.test(text)), "I10. from X20. (radius 10) to X40. (radius 20) is a legal R10 quarter arc");
	assert.match(arc("G2 X40. Z-10. I20. K0").warnings.join(" "), /Illegal arc/, "a diameter-valued I is flagged");
});

test("rapid rates in mm/min or in/min are converted for inch and metric programs", () => {
	const rapidTime = (program, distance, rapidRate, rapidRateUnits) => motion.analyzeChronobladeRange(makeDocument(`${program} G17 G90\nG0 X0 Y0 Z0\nG0 ${distance}\nM30`), undefined,
		{ ...mill, rapidRate, rapidRateUnits, rapidRates: undefined }).rows.find(row => row.type === "motion").timeSeconds;
	close(rapidTime("G20", "X10.", 10000, "mm"), 254 / 10000 * 60, 1e-9);
	close(rapidTime("G21", "X254.", 400, "inch"), 10 / 400 * 60, 1e-9);
	close(rapidTime("G21", "X10.", 10000, "mm"), 10 / 10000 * 60, 1e-9);
	close(rapidTime("G20", "X10.", 400, "program"), 10 / 400 * 60, 1e-9, "the default: program units per minute");
	close(rapidTime("G20", "X10.", 10000, "program"), 254 / 10000 * 60, 1e-9, "but no machine moves 10000 inches a minute");
	close(rapidTime("", "X10.", 10000, "mm"), 10 / 10000 * 60, 1e-9, "a program that doesn't say G20/G21 isn't converted");
	const [machineProfile] = machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "units", label: "Units", machineMode: "mill", gCodeDialectId: "fanucIso" }]);
	assert.equal(machineProfile.rapidRateUnits, "program");
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", machineMode: "mill", gCodeDialectId: "fanucIso", rapidRateUnits: "furlongs" }]), /rapidRateUnits/);
});
