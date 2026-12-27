const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const machine = require("../src/MetaMachineMode");
const { getSenseOptions } = require("../src/kaijuSense/options");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const BASE = { machineMode: "latheRadius", xAxisMode: "radius", gCodeDialectId: "fanucIso", defaultFeedMode: "perMinute", rapidRate: 1000,
	samples: 96, cssSurfaceSpeedUnit: "mPerMin", initialPosition: { x: 0, y: 0, z: 0 } };
const close = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
test("work frames and G53 use physical travel for both reports without moving on frame selection", () => {
	const source = "G54 G0 X10 Y5 Z20\nG55\nG0 X0\nG53 G0 X0\nG0 X10";
	const options = { ...BASE, workOffsets: { G54: { x: 100, y: 0, z: 0 }, G55: { x: 200, y: 50, z: 30 } } };
	const document = makeDocument(source);
	const vision = motion.analyzeVisionRange(document, undefined, options).rows.filter(row => row.type === "motion");
	const chrono = motion.analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.type === "motion");
	assert.equal(chrono.length, 3);
	for (const [index, seconds] of [5.4, 12, 12.6].entries()) {
		close(chrono[index].timeSeconds, seconds); close(vision[index + 1].timeSeconds, seconds);
	}
	assert.equal(vision[2].points.at(-1).y, 5);
	assert.equal(vision[2].points.at(-1).z, 20);
	close(vision[2].points[0].x, 200); close(vision[2].points.at(-1).x, 0);
	close(motion.estimateMotionAtLine(document, 3, {code: 0}, options).timeSeconds, 12);
});

test("C work offsets preserve physical angle at frame changes and affect rotary timing", () => {
	const source = "G54 G0 X20 C0\nG55\nG1 C0 F100";
	const options = { ...BASE, workOffsets: { G54: {c: 90}, G55: {c: 180} } };
	const document = makeDocument(source);
	const vision = motion.analyzeVisionRange(document, undefined, options).rows.filter(row => row.type === "motion").at(-1);
	const chrono = motion.analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.type === "motion").at(-1);
	close(vision.timeSeconds, 54); close(chrono.timeSeconds, 54);
	close(vision.points[0].x, 0); close(vision.points[0].y, 20);
	close(vision.points.at(-1).x, -20); close(vision.points.at(-1).y, 0);
});

test("shared XYZ shift places work moves and machine moves in one physical frame", () => {
	const options = {
		...BASE, initialPosition: { coordinateSystem: "G53", x: 0, y: 0, z: 0 },
		workOffsets: { G54: { z: -220 }, G55: { x: 10, z: -220 } },
		workReferenceShift: { x: 10, y: -20, z: 320 }
	};
	const document = makeDocument("G54 G0 X0 Y0 Z0\nG55 G0 X0\nG53 G0 Z-250\nG54 G0 X0");
	const result = motion.analyzeVisionRange(document, undefined, options).rows;
	assert.deepEqual(result.map(row => row.points.at(-1)), [
		{ x: 10, y: -20, z: 100 }, { x: 20, y: -20, z: 100 },
		{ x: 20, y: -20, z: -250 }, { x: 10, y: -20, z: -250 }
	]);
	assert.equal(result[2].distance, 350);
	assert.equal(motion.estimateMotionAtLine(document, 2, { code: 0 }, options).distance, 350);
	assert.equal(motion.analyzeChronobladeRange(document, undefined, options).rows.find(row => row.lineNumber === 3).distance, 350);
	const rebased = motion.analyzeVisionRange(document, undefined, { ...options, referenceFrame: "G54" }).rows;
	assert.deepEqual(rebased[0].points.at(-1), { x: 0, y: 0, z: 0 });
	assert.deepEqual(rebased[2].points.at(-1), { x: 10, y: 0, z: -350 });
	assert.equal(rebased[2].distance, 350);
});
function rows(source, options = {}) {
	return motion.analyzeVisionRange(makeDocument(source), undefined, { ...BASE, ...options }).rows.filter(row => row.type === "motion");
}
function estimate(source, options = {}) {
	const document = makeDocument(source);
	return motion.estimateMotionAtLine(document, document.lineCount - 1, { code: 1 }, { ...BASE, ...options });
}

test("rapid axis rates use the longest axis time, physical diameter X, and ignore stationary zero-rate axes", () => {
	const options = { rapidRates: { x: 600, y: 6000, z: 60, c: 360 } };
	close(rows("G0 X100 Y50 Z10", options)[0].timeSeconds, 10);
	close(rows("G0 X100", { ...options, xAxisMode: "diameter" })[0].timeSeconds, 5);
	close(rows("G0 X100", { rapidRates: { x: 600, y: 0 } })[0].timeSeconds, 10);
	assert.ok(Number.isNaN(rows("G0 Y50", { rapidRates: { y: 0 } })[0].timeSeconds));
	// The existing scalar model remains active when no linear axis rates are set.
	close(rows("G0 X100 Y100")[0].timeSeconds, Math.hypot(100, 100) / 1000 * 60);
});

test("C rapid timing uses angular travel and synchronizes with linear axes", () => {
	const options = { rapidRates: { x: 600, c: 360 } };
	const rotary = rows("G0 X20 C0\nG0 H180 X120", options).at(-1);
	close(rotary.timeSeconds, 30);
	close(rows("G0 X20 C0\nG0 H180", options).at(-1).timeSeconds, 30);
	assert.ok(Number.isNaN(rows("G0 X20 C0\nG0 H180").at(-1).timeSeconds));
});

test("C travel rules choose direct, shortest, positive, and negative paths while incremental turns remain full", () => {
	const source = "G0 X20 C350\nG1 C10 F100";
	close(rows(source)[1].timeSeconds, 204);
	for (const cAxisTravel of ["shortest", "positive"]) close(rows(source, { cAxisTravel })[1].timeSeconds, 12);
	close(rows(source, { cAxisTravel: "negative" })[1].timeSeconds, 204);
	const reverse = rows("G0 X20 C10\nG1 C350 F100", { cAxisTravel: "negative", cAxisCoordinates: "continuous" })[1];
	close(reverse.end.c, -10); close(reverse.timeSeconds, 12);
	for (const command of ["H720", "G91 C720"]) close(rows("G0 X20 C0\nG1 " + command + " F100", { cAxisTravel: "shortest" })[1].timeSeconds, 432);
	const polar = rows("G0 X20 C350\nG12.1\nG1 C10 F100", { cAxisTravel: "shortest" }).at(-1);
	// C10 is a length there, whatever the travel rule, on a shape turned by its start angle.
	close(polar.end.y, 10);
	close(polar.points.at(-1).y, 20 * Math.sin(350 * Math.PI / 180) + 10 * Math.cos(350 * Math.PI / 180));
});

test("the first C goes the machine's way round from C0, unless C keeps its turns", () => {
	const first = options => {
		const row = rows("G0 X20\nG1 C270 F100", options)[1];
		return [row.end.c, Math.round(row.timeSeconds)];
	};
	assert.deepEqual(first({ cAxisTravel: "shortest" }), [270, 54]);
	assert.deepEqual(first({ cAxisTravel: "negative" }), [270, 54]);
	assert.deepEqual(first({ cAxisTravel: "positive" }), [270, 162]);
	assert.deepEqual(first({ cAxisTravel: "direct" }), [270, 162]);
	assert.deepEqual(first({ cAxisTravel: "shortest", cAxisCoordinates: "continuous" }), [270, 162]);
});

test("rotary feed rules produce distinct controller lengths and sample-independent physical timing", () => {
	const source = "G0 X20 C0\nG1 H90 F100";
	close(rows(source)[1].timeSeconds, 54);
	close(rows(source, { rotaryFeedRule: "scaledDegrees", rotaryFeedScale: 2 })[1].timeSeconds, 108);
	const physical = rows(source, { rotaryFeedRule: "physical" })[1];
	close(physical.timeSeconds, 10 * Math.PI / 100 * 60);
	assert.ok(Number.isNaN(rows(source, { rotaryFeedRule: "linearOnly" })[1].timeSeconds));
	close(rows("G0 X20 C0\nG1 H90 W10 F100", { rotaryFeedRule: "linearOnly" })[1].timeSeconds, 6);
	const helix = "G0 X20 C0\nG1 H90 W10 F100";
	close(rows(helix, { rotaryFeedRule: "physical" })[1].timeSeconds, Math.hypot(10 * Math.PI, 10) / 100 * 60);
	const changingRadius = "G0 X20 C0\nG1 X40 H720 W10 F100";
	close(rows(changingRadius, { rotaryFeedRule: "physical", samples: 12 })[1].timeSeconds,
		rows(changingRadius, { rotaryFeedRule: "physical", samples: 500 })[1].timeSeconds, 1e-12);
	close(rows(source.replace("F100", "G97 S1000 G99 F0.1"), { rotaryFeedRule: "physical" })[1].timeSeconds, physical.timeSeconds);
});

test("turret timings wrap by station count and respect indexing direction", () => {
	function toolTime(source, turretIndexing) {
		return motion.analyzeChronobladeRange(makeDocument(source), undefined, { ...BASE, toolChangeSeconds: 4, extraStationSeconds: 0.5,
			turretStationCount: 12, turretIndexing }).rows.filter(row => row.type === "tool").at(-1).timeSeconds;
	}
	close(toolTime("T1200\nT0100", "shortest"), 4);
	close(toolTime("T1200\nT0100", "increasing"), 4);
	close(toolTime("T1200\nT0100", "decreasing"), 9);
	close(toolTime("T0100\nT0400", "shortest"), 5);
	close(toolTime("T0101\nT0102", "shortest"), 0);
});

test("a turret doesn't index to set or cancel an offset", () => {
	const times = (source, options = {}) => motion.analyzeChronobladeRange(makeDocument(source), undefined, { ...BASE, toolChangeSeconds: 4, extraStationSeconds: 0.5, turretStationCount: 12, ...options })
		.rows.filter(row => row.type === "tool").map(row => [row.instruction, row.timeSeconds]);
	assert.deepEqual(times("T0100\nT0101\nG0 X50. Z0.\nT0100\nT0300\nT0303\nT0300"), [["T0100", 4], ["T0101", 0], ["T0100", 0], ["T0300", 4.5], ["T0303", 0], ["T0300", 0]]);
	assert.deepEqual(times("T1212\nT0\nT0202\nT0000\nT0202"), [["T1212", 4], ["T0", 0], ["T0202", 4.5], ["T0000", 0], ["T0202", 0]], "T0 leaves the station that is in");
	assert.deepEqual(times("T0\nT0101"), [["T0", 0], ["T0101", 4]]);
	assert.deepEqual(times("T0101\nT0102\nT112\nT0202\nT0101"), [["T0101", 4], ["T0102", 0], ["T112", 0], ["T0202", 4], ["T0101", 4]], "another offset of the same station");
	assert.deepEqual(times("T1 M6\nT0 M6\nT1 M6", { machineMode: "mill", xAxisMode: "radius", turretStationCount: undefined }), [["T1", 4], ["T0", 4], ["T1", 4]], "on a mill T0 empties the spindle");
});

test("physical spindle limit caps fixed and CSS RPM without inventing a program limit", () => {
	const fixed = estimate("G0 X10\nG97 S6000 G99 G1 X20 F1", { maxSpindleRpm: 3000 });
	close(fixed.minRpm, 3000); close(fixed.timeSeconds, 0.2);
	const css = estimate("G0 X10\nG96 S10000 G99 G1 X20 F1", { maxSpindleRpm: 3000 });
	close(css.minRpm, 3000); close(css.timeSeconds, 0.2);
	assert.equal(css.rpmLimit, undefined);
	assert.ok(!css.warnings.some(warning => warning.includes("unclamped")));
	const lowerProgramLimit = estimate("G0 X10\nG50 S1000\nG96 S10000 G99 G1 X20 F1", { maxSpindleRpm: 3000 });
	close(lowerProgramLimit.minRpm, 1000); close(lowerProgramLimit.timeSeconds, 0.6);
	const higherProgramLimit = estimate("G0 X10\nG50 S6000\nG96 S10000 G99 G1 X20 F1", { maxSpindleRpm: 3000 });
	close(higherProgramLimit.minRpm, 3000);
	const physical = estimate("G0 X20 C0\nG96 S10000 G99 G1 H90 F1", { maxSpindleRpm: 3000, rotaryFeedRule: "physical" });
	close(physical.timeSeconds, 10 * Math.PI / 3000 * 60);
});

test("G96 takes its unit from G20 and G21 unless the machine sets one, and X as the machine does", () => {
	const rpm = (source, options) => {
		const { minRpm, maxRpm } = estimate(`${source}\nG96 S300 G99\nG1 X2 Z-1 F.01`, { machineMode: "latheDiameter", xAxisMode: "diameter", initialPosition: { x: 2, y: 0, z: 0 }, cssSurfaceSpeedUnit: "program", ...options });
		close(minRpm, maxRpm);
		return Math.round(minRpm);
	};
	const inchFeet = Math.round(300 * 12 / (Math.PI * 2)), mmMetres = Math.round(300000 / (Math.PI * 2));
	assert.equal(rpm("G20"), inchFeet);
	assert.equal(rpm("G21"), mmMetres);
	assert.equal(rpm("G90"), mmMetres, "m/min until the program says");
	assert.equal(rpm("G20", { cssSurfaceSpeedUnit: undefined }), inchFeet);
	// A set unit holds whatever the program's units, and X is still the program's.
	assert.equal(rpm("G20", { cssSurfaceSpeedUnit: "mPerMin" }), Math.round(300000 / (Math.PI * 50.8)));
	assert.equal(rpm("G21", { cssSurfaceSpeedUnit: "sfm" }), Math.round(300 * 12 / (Math.PI * 2 / 25.4)));
	assert.equal(rpm("G90", { cssSurfaceSpeedUnit: "sfm" }), inchFeet);
	assert.equal(rpm("G20", { machineMode: "latheRadius", xAxisMode: "radius" }), Math.round(300 * 12 / (Math.PI * 4)), "X2. is a 4 inch diameter");
	const taper = options => estimate("G20\nG96 S300 G99\nG1 X4 Z-1 F.01", { initialPosition: { x: 2, y: 0, z: 0 }, cssSurfaceSpeedUnit: "program", ...options });
	close(taper({ xAxisMode: "diameter" }).timeSeconds, Math.hypot(1, 1) / .01 * 60 / (300 * 12 / (Math.PI * 3)));
	close(taper({ xAxisMode: "radius" }).timeSeconds, Math.hypot(2, 1) / .01 * 60 / (300 * 12 / (Math.PI * 6)));
});

test("startup modes initialize shared state and explicit commands override them", () => {
	const initialPosition = { x: 10, y: 0, z: 0 };
	close(rows("G1 X5 F60", { startupDistanceMode: "incremental", initialPosition })[0].end.x, 15);
	close(rows("G90 G1 X5 F60", { startupDistanceMode: "incremental", initialPosition })[0].end.x, 5);
	const arc = motion.analyzeArcsInDocument(makeDocument("G2 X0 Z10 I-10 K0"), { ...BASE, initialPosition, startupPlane: "xz" });
	assert.equal(arc.get(0).validation.valid, true);
	const override = motion.analyzeArcsInDocument(makeDocument("G17 G3 X0 Y10 I-10 J0"), { ...BASE, initialPosition, startupPlane: "xz" });
	assert.equal(override.get(0).validation.valid, true);
	assert.equal(estimate("G1 X10 F1 S100", { startupSpindleMode: "css" }).spindleMode, "css");
	assert.equal(estimate("G97 G1 X10 F1 S100", { startupSpindleMode: "css" }).spindleMode, "fixed");
	assert.equal(estimate("G98 G1 X10 F60", { defaultFeedMode: "perRev" }).feedMode, "perMinute");
});

test("a lathe starts in X-Z and a mill in X-Y unless the machine or program says otherwise", () => {
	const initialPosition = { x: 10, y: 0, z: 0 };
	const arc = (source, options) => [...motion.analyzeArcsInDocument(makeDocument(source), { ...BASE, initialPosition, ...options }).values()].map(({ validation }) => validation.valid);
	const plane = (source, options) => motion.getModalStateAtLine(makeDocument(source), 0, { ...BASE, ...options }).modalGroups.find(entry => entry.key === "plane").code;
	for (const machineMode of ["latheRadius", "latheDiameter"]) {
		for (const startupPlane of [undefined, "xy", "xz"]) assert.deepEqual(arc("G2 X0 Z10 I-10 K0", { machineMode, startupPlane, xAxisMode: "radius" }), [true], `${machineMode} ${startupPlane}`);
		assert.deepEqual(arc("G17 G3 X0 Y10 I-10 J0", { machineMode, xAxisMode: "radius" }), [true], "G17 still means X-Y");
		assert.equal(plane("G0 X0.", { machineMode, startupPlane: "xy" }), "G18");
	}
	assert.deepEqual(arc("G3 X0 Y10 I-10 J0", { machineMode: "mill", startupPlane: "xy" }), [true]);
	assert.deepEqual(arc("G2 X0 Z10 I-10 K0", { machineMode: "mill", startupPlane: "xz" }), [true]);
	assert.equal(plane("G0 X0.", { machineMode: "mill", startupPlane: "xy" }), "G17");
	assert.equal(plane("G0 X0.", { machineMode: "latheDiameter", startupPlane: "yz" }), "G19");
});

test("machine behavior settings persist and reach every analysis consumer", async () => {
	configurationValues.clear();
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) || fallback, update: async (key, value) => stored.set(key, value) } });
	const document = makeDocument("G1 X10");
	await machine.saveMachineProfiles(document, [{ ...machine.GENERIC_MACHINE_PROFILE, id: "configured", label: "Configured", machineMode: "mill",
		rapidRates: { x: 1234, y: null, z: 789, c: 360 }, turretStationCount: 12, turretIndexing: "decreasing", cAxisTravel: "shortest",
		rotaryFeedRule: "scaledDegrees", rotaryFeedScale: 2, maxSpindleRpm: 3000, cssSurfaceSpeedUnit: "sfm",
		startupFeedMode: "perRev", startupPlane: "xz", startupDistanceMode: "incremental", startupSpindleMode: "css" }]);
	await machine.setMachineProfile(document, "configured");
	for (const options of [getSenseOptions(document), getVisionOptions(document), getChronobladeOptions(document)]) {
		assert.equal(options.rapidRates.x, 1234); assert.equal(options.rapidRates.y, null);
		assert.equal(options.turretStationCount, 12); assert.equal(options.cAxisTravel, "shortest");
		assert.equal(options.maxSpindleRpm, 3000); assert.equal(options.cssSurfaceSpeedUnit, "sfm");
		assert.equal(options.defaultFeedMode, "perRev"); assert.equal(options.startupPlane, "xz");
	}
	for (const change of [{ turretStationCount: 2.5 }, { rapidRates: { c: -1 } }, { startupPlane: "bad" }, { rotaryFeedRule: "scaledDegrees", rotaryFeedScale: 0 }]) {
		assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "invalid", label: "Invalid", ...change }]));
	}
});
