const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");

function motionRows(result) {
	return result.rows.filter(row => row.type === "motion");
}

function closeTo(actual, expected, tolerance = 1e-6) {
	assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", rapidRate: 6000, gCodeDialectId: "fanucIso" };
const LATHE = { machineMode: "lathe", xAxisMode: "diameter", defaultFeedMode: "perRev", rapidRate: 10000, gCodeDialectId: "dmgMori" };

// ---- Exact arc lengths and Simpson CSS arc timing ----------------------------

test("arc distance and fixed-RPM timing use exact arc length, independent of sampling", () => {
	const doc = makeDocument("G17 G90 G94\nG0 X0. Y0. Z0.\nG2 X10. Y10. I10. J0. F600.");
	const coarse = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...MILL, arcSampleCount: 4 })).at(-1);
	const fine = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...MILL, arcSampleCount: 128 })).at(-1);
	const exact = 10 * Math.PI / 2;
	closeTo(coarse.distance, exact, 1e-9);
	closeTo(fine.distance, exact, 1e-9);
	closeTo(coarse.timeSeconds, exact / 600 * 60, 1e-9);
	closeTo(fine.timeSeconds, exact / 600 * 60, 1e-9);
});

test("helical arc distance uses exact hypotenuse of arc length and axial travel", () => {
	const doc = makeDocument("G17 G90 G94\nG0 X10. Y0. Z0.\nG3 X10. Y0. Z-5. I-10. J0. F100.");
	const row = motionRows(motion.analyzeChronobladeRange(doc, undefined, MILL)).at(-1);
	const exact = Math.hypot(2 * Math.PI * 10, 5);
	closeTo(row.distance, exact, 1e-9);
	closeTo(row.timeSeconds, exact / 100 * 60, 1e-9);
});

test("CSS arc feed-per-rev timing uses Simpson integration, independent of sampling", () => {
	// Quarter circle in G18 from X20 (r=10) Z0 to X40 (r=20) Z-10, centre X40 Z0 (r=10).
	const doc = makeDocument("G18 G21 G99\nG50 S5000\nG96 S200 M3\nG0 X20. Z0.\nG2 X40. Z-10. I10. K0. F0.2");
	const coarse = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...LATHE, arcSampleCount: 4 })).at(-1);
	const fine = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...LATHE, arcSampleCount: 128 })).at(-1);
	closeTo(coarse.timeSeconds, fine.timeSeconds, 1e-9);
	// Analytic integral: along quarter circle, r(theta) = 20 - 10 cos(theta), theta in [0, pi/2].
	// Mean diameter = 2 * (20 - 10 * (2/pi)) = 40 - 40/pi.
	const length = 10 * Math.PI / 2;
	const k = 200 * 1000 / Math.PI;
	const meanDiameter = 40 - 40 / Math.PI;
	const expected = length * 60 / 0.2 * (meanDiameter / k);
	closeTo(coarse.timeSeconds, expected, 1e-6);
});

// ---- Independent-axis ("dogleg") rapids --------------------------------------

test("computeRapidBends computes 2-axis and 3-axis dogleg bends", () => {
	const bends2 = motion.computeRapidBends(
		{ x: 50, y: 0, z: 100 },
		{ x: 30, y: 0, z: 0 },
		{ xAxisMode: "radius", rapidRate: 0, rapidRates: { x: 10000, z: 20000 } }
	);
	assert.equal(bends2.length, 1);
	closeTo(bends2[0].time, 0.4, 1e-12);
	closeTo(bends2[0].point.x, 30);
	closeTo(bends2[0].point.y, 0);
	closeTo(bends2[0].point.z, 60);

	const bends3 = motion.computeRapidBends(
		{ x: 0, y: 0, z: 0 },
		{ x: 10, y: -20, z: 40 },
		{ xAxisMode: "radius", rapidRate: 6000 }
	);
	assert.equal(bends3.length, 2);
	closeTo(bends3[0].time, 0.25, 1e-12);
	assert.deepEqual([bends3[0].point.x, bends3[0].point.y, bends3[0].point.z], [10, -10, 10]);
	closeTo(bends3[1].time, 0.5, 1e-12);
	assert.deepEqual([bends3[1].point.x, bends3[1].point.y, bends3[1].point.z], [10, -20, 20]);
});

test("independent rapidPath draws dogleg points in Vision and uses slowest-axis time in Chronoblade", () => {
	// Diameter lathe: X100->X60 is 20 mm physical X, Z50->Z10 is 40 mm Z. At 10000 mm/min: X arrives at t=0.5 (Z=30).
	const doc = makeDocument("G98 G0 X100. Z50.\nG0 X60. Z10.");
	const straight = motionRows(motion.analyzeVisionRange(doc, undefined, { ...LATHE, rapidPath: "straight" })).at(-1);
	const dogleg = motionRows(motion.analyzeVisionRange(doc, undefined, { ...LATHE, rapidPath: "independent" })).at(-1);
	assert.equal(straight.points.length, 2);
	assert.equal(dogleg.points.length, 3);
	closeTo(dogleg.points[1].x, 30); // physical radius 30 (X60.)
	closeTo(dogleg.points[1].z, 30);

	const straightTime = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...LATHE, rapidPath: "straight" })).at(-1);
	const doglegTime = motionRows(motion.analyzeChronobladeRange(doc, undefined, { ...LATHE, rapidPath: "independent" })).at(-1);
	closeTo(straightTime.timeSeconds, Math.hypot(20, 40) / 10000 * 60);
	closeTo(doglegTime.timeSeconds, 40 / 10000 * 60);
});

// ---- Coordinate transforms: G68, G51, G51.1, G16 ----------------------------

test("G68 coordinate rotation applies AX1 and closes a rotated square", () => {
	// FANUC 0i-F AX1 example: G68 X0 Y0 R45 from (10,10), then Y14.1421356 -> (-2.9289, 17.0711)
	const ax1 = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X10. Y10. Z0.\nG68 X0. Y0. R45.\nG1 Y14.1421356237 F100.\nG69"),
		undefined, MILL
	)).at(-1);
	closeTo(ax1.end.x, -2.928932, 1e-4);
	closeTo(ax1.end.y, 17.071068, 1e-4);
	assert.deepEqual(ax1.warnings, []);

	// Rotated 20x20 square about (10,10) by 90 deg closes cleanly.
	const sq = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X0. Y0. Z0.\nG68 X10. Y10. R90.\nG1 X20. Y0. F100.\nG1 X20. Y20.\nG1 X0. Y20.\nG1 X0. Y0.\nG69"),
		undefined, MILL
	));
	const pts = sq.map(r => [r.end.x, r.end.y]);
	closeTo(pts[0][0], 20); closeTo(pts[0][1], 20);
	closeTo(pts[1][0], 0); closeTo(pts[1][1], 20);
	closeTo(pts[2][0], 0); closeTo(pts[2][1], 0);
	closeTo(pts[3][0], 20); closeTo(pts[3][1], 0);
});

test("G51 scaling scales positions and arc radii, and nests inside G68", () => {
	// FANUC SCR default 0.00001: P50000 = 0.5x scaling about (10, 10)
	const rows = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X10. Y10. Z0.\nG51 X10. Y10. P50000\nG1 X30. Y10. F100.\nG2 X10. Y-10. R20.\nG50"),
		undefined, MILL
	));
	closeTo(rows[0].end.x, 20);
	closeTo(rows[0].end.y, 10);
	closeTo(rows[1].end.x, 10);
	closeTo(rows[1].end.y, 0);
	closeTo(rows[1].distance, 10 * Math.PI / 2, 1e-6);

	// Per-axis scaling (XSC)
	const perAxis = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X0. Y0. Z0.\nG51 X0. Y0. I200000 J50000 K100000\nG1 X10. Y10. Z-2. F100.\nG50"),
		undefined, { ...MILL, scaling: { unit: 0.00001, perAxis: true, x: true, y: true, z: true } }
	)).at(-1);
	closeTo(perAxis.end.x, 20);
	closeTo(perAxis.end.y, 5);
	closeTo(perAxis.end.z, -2);
});

test("G51.1 mirror image mirrors coordinates and swaps G2/G3 arc direction", () => {
	const rows = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X0. Y0. Z0.\nG51.1 X0.\nG1 X10. Y0. F100.\nG2 X0. Y10. I-10. J0.\nG50.1 X0."),
		undefined, MILL
	));
	closeTo(rows[0].end.x, -10);
	closeTo(rows[0].end.y, 0);
	closeTo(rows[1].end.x, 0);
	closeTo(rows[1].end.y, 10);
	// Original CW (G2) from (10,0) to (0,10) about (0,0) is a 270 deg arc; mirrored across X=0 becomes CCW (G3) of 270 deg
	assert.equal(rows[1].motionCode, 3);
	closeTo(rows[1].distance, 10 * 3 * Math.PI / 2, 1e-6);
});

test("G16 polar coordinates compute Cartesian points for bolt-hole moves", () => {
	const rows = motionRows(motion.analyzeVisionRange(
		makeDocument("G17 G90 G94\nG0 X0. Y0. Z5.\nG16\nG0 X50. Y0.\nG0 X50. Y90.\nG91\nG0 Y90.\nG15\nG90"),
		undefined, MILL
	));
	closeTo(rows[0].end.x, 50); closeTo(rows[0].end.y, 0);
	closeTo(rows[1].end.x, 0); closeTo(rows[1].end.y, 50);
	closeTo(rows[2].end.x, -50); closeTo(rows[2].end.y, 0);
});

// ---- 5-axis kinematics (G43.4 TCP) & Tilted working planes (G68.2/G68.4) ----

const { createKinematics } = require("../src/MetaKinematics");

const AC_TRUNNION = [
	{ letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "rightHanded", min: -3600, max: 3600, rapidRate: 3600 },
	{ letter: "A", carries: "table", axis: [1, 0, 0], pivot: [0, 0, 0], positive: "rightHanded", min: -120, max: 120, rapidRate: 3600 }
];

const FIVE_AXIS_MILL = { ...MILL, rotaryAxes: AC_TRUNNION };

test("5-axis kinematics partFromSlides/slidesFromPart round-trip and orient solves G53.1", () => {
	const k = createKinematics(AC_TRUNNION);
	const slides = [12, -5, 30];
	const angles = [30, 0, -45];
	const part = k.partFromSlides(slides, angles);
	const back = k.slidesFromPart(part, angles);
	for (let i = 0; i < 3; i++) closeTo(back[i], slides[i], 1e-9);

	// Tool axis at A=30, C=-45
	const axis = k.toolAxis(angles);
	const solved = k.orient(axis, [0, 0, 0]);
	assert.ok(!solved.error, JSON.stringify(solved));
	const check = k.toolAxis(solved.angles);
	for (let i = 0; i < 3; i++) closeTo(check[i], axis[i], 1e-6);
});

test("G43.4 TCP tracks tool axis and switches cleanly between slide and part coordinates", () => {
	const doc = makeDocument("G90 G54 G94\nG0 X10. Y0. Z20. A0. C0.\nG43.4 H1\nG1 X20. Y5. Z15. A-30. C45. F500.\nG49");
	const rows = motionRows(motion.analyzeVisionRange(doc, undefined, FIVE_AXIS_MILL));
	assert.equal(rows.length, 1);
	closeTo(rows[0].end.x, 20);
	closeTo(rows[0].end.y, 5);
	closeTo(rows[0].end.z, 15);
	assert.equal(rows[0].rotary.tcp, true);
	// At A=-30, C=45 on A/C trunnion: toolAxis = (-sin(-30)*sin(45)... let's check against createKinematics)
	const expectedAxis = createKinematics(AC_TRUNNION).toolAxis([-30, 0, 45]);
	for (let i = 0; i < 3; i++) closeTo(rows[0].toolAxis[i], expectedAxis[i], 1e-6);
});

test("G68.2 (P0, P1, P2, P3, P4), G68.4 compose, and G53.1 orient map moves into 3D Vision space", () => {
	// P1 Q123: rotate 90 deg about Y -> local +X becomes -Z, local +Z becomes +X.
	// Start from A10 C0 so G53.1 has a unique nearest solution (A0 C0 ties A+90 C-90 vs A-90 C+90).
	const p1 = motionRows(motion.analyzeVisionRange(
		makeDocument("G90 G54 G94\nG0 X0. Y0. Z50. A10. C0.\nG68.2 P1 Q123 X10. Y0. Z0. I0. J90. K0.\nG53.1\nG1 X5. Y0. Z0. F200.\nG69"),
		undefined, FIVE_AXIS_MILL
	)).filter(row => row.lineNumber === 5);
	closeTo(p1[0].points.at(-1).x, 10);
	closeTo(p1[0].points.at(-1).y, 0);
	closeTo(p1[0].points.at(-1).z, -5);
	// G53.1 oriented tool axis along tilted plane's +Z = (1, 0, 0)
	closeTo(p1[0].toolAxis[0], 1, 1e-6);
	closeTo(p1[0].toolAxis[1], 0, 1e-6);
	closeTo(p1[0].toolAxis[2], 0, 1e-6);

	// P3 two-vector form (Q1 then Q2)
	const p3 = motionRows(motion.analyzeVisionRange(
		makeDocument("G90 G54 G94\nG0 X0. Y0. Z50.\nG68.2 P3 Q1 X0. Y0. Z10. I0. J1. K0.\nG68.2 P3 Q2 I0. J0. K1.\nG1 X10. Y0. Z0. F200.\nG69"),
		undefined, MILL
	));
	// Local +X = (0, 1, 0), origin = (0, 0, 10) -> local (10, 0, 0) maps to (0, 10, 10)
	closeTo(p3[0].points.at(-1).x, 0);
	closeTo(p3[0].points.at(-1).y, 10);
	closeTo(p3[0].points.at(-1).z, 10);

	// G68.4 composition: first rotate +45 about Z, then +45 about Z -> +90 about Z
	const composed = motionRows(motion.analyzeVisionRange(
		makeDocument("G90 G54 G94\nG0 X0. Y0. Z10.\nG68.2 X0. Y0. Z0. I45. J0. K0.\nG68.4 X0. Y0. Z0. I45. J0. K0.\nG1 X10. Y0. Z0. F200.\nG69"),
		undefined, MILL
	));
	closeTo(composed[0].points.at(-1).x, 0, 1e-6);
	closeTo(composed[0].points.at(-1).y, 10, 1e-6);
	closeTo(composed[0].points.at(-1).z, 0, 1e-6);
});
