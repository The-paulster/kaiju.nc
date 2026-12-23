// Programs in inches on machines set up in millimetres, and programs that change units.
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { withProgramUnitRapidRates, withProgramUnitLengths } = require("../src/MetaMachineUnits");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const close = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const METRIC = {
	...machine.GENERIC_MACHINE_PROFILE, id: "shop", label: "Shop", machineMode: "mill",
	workOffsets: { G54: { x: -300, y: -200, z: -400 } }, referencePositions: { 2: { z: -20 } }, toolChangeZ: -50, toolChangeZFrame: "machine"
};

async function open(text, profile) {
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });
	const document = makeDocument(text, { uri: `units-${Math.random()}.nc` });
	if (profile) {
		await machine.saveMachineProfiles(document, [profile]);
		await machine.setMachineProfile(document, profile.id);
	}
	return document;
}
const options = document => machine.getMachineModeForDocument(document).motionOptions;
const report = document => motion.analyzeChronobladeRange(document, undefined, getChronobladeOptions(document));
function alerts(document) {
	const found = [];
	updateDiagnostics(document, { set: (_, items) => found.push(...items), delete() {} });
	return found;
}

// The same part in either unit.
const part = (units, scale) => {
	const at = value => (value * scale).toFixed(5);
	return `${units} G90 G17 G94 G54\nT1 M6\nS1000 M3\nG0 X${at(25.4)} Y${at(50.8)}\nG43 H1 Z${at(25.4)}\nG99 G83 X${at(25.4)} Y${at(50.8)} Z${at(-20)} R${at(2)} Q${at(4)} F${at(200)}\nG80\nG53 G0 Z0.\nG30 P2 G91 Z0.\nG90 G53 G0 X0. Y0.\nT2 M6\nM30`;
};

test("an inch program on a machine set up in mm has the path, times and alerts of its metric twin", async () => {
	const metric = await open(part("G21", 1), METRIC), metricReport = report(metric);
	const inch = await open(part("G20", 1 / 25.4), METRIC), inchReport = report(inch);
	close(inchReport.summary.totalTimeSeconds, metricReport.summary.totalTimeSeconds, 0.01);
	close(inchReport.summary.totalDistance * 25.4, metricReport.summary.totalDistance, 0.01);
	assert.deepEqual(alerts(inch).map(item => item.code), alerts(metric).map(item => item.code));
	close(options(inch).workOffsets.G54.x, -300 / 25.4);
	close(options(inch).referencePositions[2].z, -20 / 25.4);
	close(options(inch).toolChangeZ, -50 / 25.4);
	assert.equal(machine.getMachineModeForDocument(inch).machineProfile.workOffsets.G54.x, -300, "the machine itself stays as it was entered");
});

test("metric programs, and ones that don't say, get the machine's numbers as they are", async () => {
	for (const text of [part("G21", 1), "G90 G54 G0 X10.\nM30", "(G20)\nG21 G0 X1.\nG20\nM30", "#20=5\nG0 X#20\nM30"]) {
		const document = await open(text, METRIC);
		assert.deepEqual(options(document).workOffsets, { G54: { ...METRIC.workOffsets.G54, c: 0 } }, text);
		assert.equal(options(document).peckClearance, 1);
	}
});

test("numbers that can be inches stay inches", async () => {
	const inchShop = { ...METRIC, rapidRate: 1000, workOffsets: { G54: { x: -12.5, y: -8, z: -160 } }, referencePositions: {}, toolChangeZ: 4, peckClearance: 0.04, chipBreakRetract: 0.02 };
	for (const profile of [inchShop, { ...inchShop, rapidRateUnits: "inch" }, { ...inchShop, rapidRate: 10000, workOffsets: { G54: { x: -12.5 } } }]) {
		const document = await open(part("G20", 1), profile);
		for (const [axis, value] of Object.entries(profile.workOffsets.G54)) assert.equal(options(document).workOffsets.G54[axis], value);
		assert.deepEqual([options(document).toolChangeZ, options(document).peckClearance, options(document).chipBreakRetract], [4, 0.04, 0.02]);
	}
	// What was entered for this program is in its units.
	const document = await open(part("G20", 1), METRIC);
	await machine.saveDocumentWorkOffsets(document, { G54: { x: -200 } });
	assert.equal(options(document).workOffsets.G54.x, -200);
});

test("KAIJU's own peck distances are 1 and 0.5 mm in an inch program too", async () => {
	for (const profile of [undefined, { ...METRIC, workOffsets: {} }]) {
		const document = await open("N1G20\nG0X1.\nM30", profile);
		close(options(document).peckClearance, 1 / 25.4);
		close(options(document).chipBreakRetract, 0.5 / 25.4);
		assert.equal(options(document).threadPullOut, 1, "in leads, so the same in both");
	}
	assert.equal(withProgramUnitLengths(METRIC, "mm"), METRIC);
	assert.equal(withProgramUnitLengths(METRIC, undefined), METRIC);
});

test("the smallest thread cut is converted where it can only be millimetres", async () => {
	const cut = async (units, threadSmallestCut) => options(await open(`${units}\nG0X1.\nM30`, { ...METRIC, workOffsets: {}, threadSmallestCut })).threadSmallestCut;
	assert.equal(await cut("G21", 0.025), 0.025);
	close(await cut("G20", 0.025), 0.025 / 25.4);
	assert.equal(await cut("G20", 0.001), 0.001, "0.001 inch");
	assert.equal(await cut("G20", 0), 0);
});

test("a rapid rate over 5000 is in mm/min, and one axis tells for the others", () => {
	const inch = { programUnits: "inch" };
	const rates = values => withProgramUnitRapidRates({ rapidRateUnits: "program", ...values }, inch);
	close(rates({ rapidRate: 10000 }).rapidRate, 10000 / 25.4);
	assert.equal(rates({ rapidRate: 1200 }).rapidRate, 1200);
	const mixed = rates({ rapidRate: 10000, rapidRates: { x: 1000, y: 1000, z: 800, c: 7200 } });
	assert.deepEqual(mixed.rapidRates, { x: 1000, y: 1000, z: 800, c: 7200 }, "typed in inches beside the rate KAIJU starts with");
	const metric = rates({ rapidRate: 10000, rapidRates: { x: 30000, y: 30000, z: 4000, c: 7200 } }).rapidRates;
	close(metric.z, 4000 / 25.4);
	assert.equal(metric.c, 7200);
	const same = { rapidRate: 10000 };
	assert.equal(withProgramUnitRapidRates(same, { programUnits: "mm" }), same);
});

test("a change of units after a position gets one warning, and no arc from there is called illegal", async () => {
	const text = "G21 G90 G17 G94\nG0 X25.4 Y0. Z0.\nG20\nG2 X2. Y0. R.5 F10.\nG1 X3.\nG21\nG0 X10. Y0.\nM30";
	const document = await open(text), found = alerts(document).filter(item => item.code !== "missingDecimal");
	assert.deepEqual(found.map(item => [item.code, item.range.start.line, item.range.start.character, item.range.end.character]), [["unitSwitch", 2, 0, 3]]);
	assert.match(found[0].message, /changes from mm \(G21\) to inches \(G20\)/);
	assert.ok(!report(document).rows.some(row => (row.warnings || []).some(warning => /Illegal arc|would alarm/.test(warning))), "nor by the reports");
	const notes = report(document).rows.filter(row => row.type === "motion").map(row => [row.lineNumber, row.warnings.some(warning => /changes from mm/.test(warning))]);
	assert.deepEqual(notes, [[4, true], [5, true], [7, false]]);
	for (const quiet of ["G21\nG20\nG0 X1.\nM30", "G21 G90\nG91 G28 Z0\nG20 G90 G0 X1.\nM30", "G21\nG4 X2.\nG20 G0 X1.\nM30", "G20 G0 X1.\nG20 G1 X2. F5.\nM30"]) {
		assert.deepEqual(alerts(await open(quiet)).filter(item => item.code === "unitSwitch"), [], quiet);
	}
});
