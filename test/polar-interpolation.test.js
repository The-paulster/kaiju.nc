const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");

const OPTIONS = {
	machineMode: "latheDiameter",
	gCodeDialectId: "fanucIso",
	defaultFeedMode: "perMinute",
	xAxisMode: "diameter",
	cssSurfaceSpeedUnit: "mPerMin",
	samples: 96,
	rapidRate: 10000
};

function motionRows(result) {
	return result.rows.filter(row => row.type === "motion");
}

function closeTo(actual, expected, tolerance = 1e-6) {
	assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test("built-in lathe profiles bind G12.1/G13.1 polar interpolation", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	for (const profileId of ["fanucIso", "dmgMori"]) {
		const profile = dialect.getGCodeDialectProfile(profileId);
		assert.equal(profile.bindings.lathe[operations.POLAR_INTERPOLATION_ENABLE].code, 12.1);
		assert.equal(profile.bindings.lathe[operations.POLAR_INTERPOLATION_DISABLE].code, 13.1);
		assert.equal(profile.bindings.mill[operations.POLAR_INTERPOLATION_ENABLE], null);
	}
});

test("polar interpolation is modal and G13.1 cancels it", () => {
	const document = makeDocument("G12.1\nG1 C20 F100\nG13.1");
	assert.equal(motion.getModalStateAtLine(document, 0, OPTIONS).polarInterpolation, true);
	assert.equal(motion.getModalStateAtLine(document, 1, OPTIONS).polarInterpolation, true);
	assert.equal(motion.getModalStateAtLine(document, 2, OPTIONS).polarInterpolation, false);
});

test("polar interpolation appears in cursor modal groups until cancelled", () => {
	const document = makeDocument("G12.1\nG1 C20 F100\nG13.1");
	assert.deepEqual(motion.getModalStateAtLine(document, 1, OPTIONS).modalGroups.find(entry => entry.key === "polarInterpolation"), {
		key: "polarInterpolation", order: 75, operation: "interpolation.polarEnable", code: "G12.1", label: "Polar coordinate interpolation on", shortLabel: "Polar interp. on"
	});
	assert.equal(motion.getModalStateAtLine(document, 2, OPTIONS).modalGroups.some(entry => entry.key === "polarInterpolation"), false);
});

test("polar X/C linear interpolation produces Cartesian face geometry", () => {
	const document = makeDocument("G0 X100\nG12.1\nG1 X80 C30 F100");
	const row = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS)).at(-1);
	assert.ok(row);
	closeTo(row.points[0].x, 50);
	closeTo(row.points[0].y, 0);
	closeTo(row.points.at(-1).x, 40);
	closeTo(row.points.at(-1).y, 30);
	closeTo(row.distance, Math.hypot(10, 30));
});

test("C outside polar mode rotates the lathe path and retains the angle for X moves", () => {
	const document = makeDocument("G0 X100\nG1 C20 F100\nG1 X80 F100");
	const rows = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS));
	assert.equal(rows.length, 2);
	closeTo(rows[1].points.at(-1).x, 40 * Math.cos(20 * Math.PI / 180));
	closeTo(rows[1].points.at(-1).y, 40 * Math.sin(20 * Math.PI / 180));
	assert.match(rows[1].endLabel, /C20/);
});

test("physical C quarter turns close a full circle in radius and diameter modes", () => {
	for (const xAxisMode of ["radius", "diameter"]) {
		const machineMode = xAxisMode === "diameter" ? "latheDiameter" : "latheRadius";
		const rows = motionRows(motion.analyzeVisionRange(makeDocument("G0 X40 C0 Z0\nG1 C90 F100\nC180\nC270\nC360"), undefined, { ...OPTIONS, machineMode, xAxisMode }));
		const radius = xAxisMode === "diameter" ? 20 : 40;
		assert.equal(rows.length, 4);
		for (let i = 0; i < 4; i++) {
			const row = rows[i];
			assert.ok(row.points.length > 2);
			closeTo(row.points.at(-1).x, radius * Math.cos((i + 1) * Math.PI / 2));
			closeTo(row.points.at(-1).y, radius * Math.sin((i + 1) * Math.PI / 2));
			closeTo(row.distance, radius * Math.PI / 2, 0.01);
			closeTo(row.timeSeconds, 54);
		}
	}
});

test("Chronoblade uses conventional C feed length while Vision keeps physical travel", () => {
	const document = makeDocument("G0 X40 C0 Z0\nG1 X60 Z10 C90 F300\nG91 H-180 W-10\nG90 G0 C0");
	const chronobladeRows = motionRows(motion.analyzeChronobladeRange(document, undefined, OPTIONS));
	const visionRows = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS));
	const firstFeedDistance = Math.hypot(10, 10, 90);
	const secondFeedDistance = Math.hypot(10, 180);
	closeTo(chronobladeRows[0].distance, firstFeedDistance);
	closeTo(chronobladeRows[0].timeSeconds, firstFeedDistance / 300 * 60);
	closeTo(chronobladeRows[1].distance, secondFeedDistance);
	closeTo(chronobladeRows[1].timeSeconds, secondFeedDistance / 300 * 60);
	assert.ok(Math.abs(visionRows[0].distance - firstFeedDistance) > 1);
	closeTo(visionRows[0].timeSeconds, chronobladeRows[0].timeSeconds);
	assert.ok(Number.isNaN(chronobladeRows[2].timeSeconds));
});

test("C feed timing uses fixed RPM in feed-per-revolution mode", () => {
	const document = makeDocument("G0 X40 C0\nG97 S600 G99\nG1 C90 F0.5");
	const row = motionRows(motion.analyzeChronobladeRange(document, undefined, OPTIONS)).at(-1);
	closeTo(row.distance, 90);
	closeTo(row.timeSeconds, 18);
});

test("physical C preserves signed full turns, incremental C/H and simultaneous X/Z", () => {
	const rows = motionRows(motion.analyzeVisionRange(makeDocument("G0 X40 C0 Z0\nG1 C360 F100\nG91 X40 C-360 Z10\nG90 H90"), undefined, OPTIONS));
	closeTo(rows[0].distance, 40 * Math.PI, 0.01);
	closeTo(rows[1].end.c, 0);
	closeTo(rows[1].points.at(-1).x, 40);
	closeTo(rows[1].points.at(-1).z, 10);
	assert.ok(rows[1].points.some(point => point.y < -20));
	closeTo(rows[2].end.c, 90);
	closeTo(rows[2].points.at(-1).y, 40);
});

test("rotary turns are drawn in full but the next block starts from the wrapped C angle", () => {
	const rows = motionRows(motion.analyzeVisionRange(makeDocument(
		"G0 X14 C0 Z0\nG1 H720 W-2 F100\nG0 C0 X2\nG1 C720 F100\nG0 C0 X14"
	), undefined, OPTIONS));
	assert.equal(rows.length, 4);
	assert.ok(rows[0].points.length > 360);
	assert.ok(rows[0].distance > 80);
	closeTo(rows[0].end.c, 0);
	closeTo(rows[1].start.c, 0);
	closeTo(rows[1].end.c, 0);
	assert.equal(rows[1].points.length, 2);
	assert.ok(rows[1].points.every(point => Math.abs(point.y) < 1e-9));
	assert.ok(rows[2].points.length > 360);
	closeTo(rows[2].end.c, 0);
	assert.equal(rows[3].points.length, 2);
});

test("polar interpolation does not rotate its virtual C coordinates", () => {
	const rows = motionRows(motion.analyzeVisionRange(makeDocument("G0 X40 C90\nG12.1\nG1 C10 F100\nG13.1\nG1 C180"), undefined, OPTIONS));
	closeTo(rows[0].points.at(-1).x, 20);
	closeTo(rows[0].points.at(-1).y, 10);
	closeTo(rows[1].points.at(-1).x, -20);
});

test("H is incremental motion on the polar C axis", () => {
	const document = makeDocument("G0 X100\nG12.1\nG1 C10 F100\nG1 H5");
	const rows = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS));
	assert.equal(rows.length, 2);
	closeTo(rows[0].points.at(-1).y, 10);
	closeTo(rows[1].points.at(-1).y, 15);
});

test("polar I/J arcs are sampled as curved geometry", () => {
	const document = makeDocument("G0 X100\nG12.1\nG3 X80 C10 I-10 J0 F100");
	const row = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS)).at(-1);
	assert.ok(row);
	assert.ok(row.points.length > 2);
	closeTo(row.points[0].x, 50);
	closeTo(row.points.at(-1).x, 40);
	closeTo(row.points.at(-1).y, 10);
	closeTo(row.distance, Math.PI * 10 / 2, 0.02);
	assert.equal(motion.analyzeArcsInDocument(document, OPTIONS).get(2).validation.valid, true);
});

test("polar full circles accept an omitted zero J centre offset", () => {
	const rows = motionRows(motion.analyzeVisionRange(makeDocument("G0 X40 C0\nG12.1\nG3 I-6 F100"), undefined, OPTIONS));
	const row = rows.at(-1);
	assert.ok(row);
	assert.ok(row.points.length > 8);
	closeTo(row.points[0].x, 20);
	closeTo(row.points.at(-1).x, 20);
	closeTo(row.points.at(-1).y, 0);
	closeTo(row.distance, Math.PI * 12, 0.02);
});

test("polar R arcs are sampled rather than reduced to a chord", () => {
	const document = makeDocument("G0 X100\nG12.1\nG3 X80 C10 R10 F100");
	const row = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS)).at(-1);
	assert.ok(row);
	assert.ok(row.points.length > 2);
	assert.ok(row.distance > Math.hypot(10, 10));
});

test("Chronoblade uses Cartesian polar distance", () => {
	const document = makeDocument("G0 X100\nG12.1\nG1 C20 F100");
	const row = motionRows(motion.analyzeChronobladeRange(document, undefined, OPTIONS)).at(-1);
	assert.ok(row);
	closeTo(row.distance, 20);
	closeTo(row.timeSeconds, 12);
});

test("polar control blocks do not create motion rows", () => {
	const document = makeDocument("G0 X100\nG12.1\nG1 C20 F100\nG13.1");
	const rows = motionRows(motion.analyzeVisionRange(document, undefined, OPTIONS));
	assert.equal(rows.length, 1);
	assert.equal(rows[0].lineNumber, 3);
});
