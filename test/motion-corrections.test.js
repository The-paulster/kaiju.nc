const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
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
	const arc = motionRows("G90 G17 G0 X0. Y0. Z0.\nG2 X10.01 Y0. R5. F100.").find(row => row.lineNumber === 2);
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

test("canned-cycle repeat counts (K) are whole numbers; other K words still need decimals", async () => {
	assert.deepEqual(await diagnostics("G99 G81 X5. Y5. Z-10. R2. F100. K3"), []);
	assert.match((await diagnostics("G1 I5. J0. K1")).map(warning => warning.message).join(), /"K1" is missing a decimal/);
	assert.match((await diagnostics("G76 X17.8 Z-25. K1 D350 F2.", "latheDiameter")).map(warning => warning.message).join(), /"K1" is missing a decimal/);
	const format = async (source, mode = "mill") => {
		const document = makeDocument(source, { uri: `format-${Math.random()}.nc` });
		await machine.setMachineMode(document, mode);
		return formatDocumentText(source, getFormattingOptions(document, { decimalPlaces: 3, addMissingDecimal: true }));
	};
	assert.equal(await format("G99 G81 X5 Y5 Z-10 R2 F100 K3"), "G99 G81 X5.000 Y5.000 Z-10.000 R2.000 F100.000 K3");
	assert.equal(await format("G1 I5 J0 K1"), "G01 I5.000 J0.000 K1.000");
	assert.match(await format("G76 X17.8 Z-25. K1 D350 F2.", "latheDiameter"), /K1\.000/);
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
	const dialect = require("../src/MetaGCodeDialect");
	const made = machine.makeMachineFromPreset("linuxcnc-mill", { existingIds: new Set() });
	dialect.setCustomGCodeDialectProfiles(dialect.normalizeCustomGCodeDialectProfiles([made.gCodeProfile]));
	try {
		const source = "G17 G90 G94 G90.1\nG0 X10. Y0 Z0\nG2 X20. Y10. I20. J0 F100.\nG91.1\nG2 X30. Y0 I0 J-10.\nM30";
		const linuxcnc = motionRows(source, { ...mill, gCodeDialectId: made.gCodeProfile.id });
		for (const row of linuxcnc) {
			close(row.distance, Math.PI * 5, 0.01); // a sampled quarter circle of R10
			assert.ok(!row.warnings.some(text => /Illegal arc/.test(text)), `line ${row.lineNumber} is a legal quarter circle`);
		}
		const status = motion.getModalStateAtLine(makeDocument(source), 2, { ...mill, gCodeDialectId: made.gCodeProfile.id });
		assert.equal(status.modalGroups.find(group => group.key === "arcCenterMode").code, "G90.1", "the bottom bar shows the mode");
		const fanuc = motionRows(source);
		assert.match(fanuc[0].warnings.join(" "), /Illegal arc/, "FANUC tables don't bind G90.1, so the arc is read as offsets and flagged");
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
	}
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
	close(rapidTime("G20", "X10.", 10000, "program"), 10 / 10000 * 60, 1e-9, "the default keeps the old reading: program units per minute");
	close(rapidTime("", "X10.", 10000, "mm"), 10 / 10000 * 60, 1e-9, "a program that doesn't say G20/G21 isn't converted");
	const [machineProfile] = machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "units", label: "Units", machineMode: "mill", gCodeDialectId: "fanucIso" }]);
	assert.equal(machineProfile.rapidRateUnits, "program");
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", machineMode: "mill", gCodeDialectId: "fanucIso", rapidRateUnits: "furlongs" }]), /rapidRateUnits/);
});
