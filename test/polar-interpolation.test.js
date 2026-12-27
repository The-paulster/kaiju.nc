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

const seen = (source, options) => motionRows(motion.analyzeVisionRange(makeDocument(source), undefined, { ...OPTIONS, ...options }));

function samePlace(actual, expected, message) {
	for (const axis of ["x", "y"]) assert.ok(Math.abs(actual[axis] - expected[axis]) < 1e-6, `${message}: ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`);
}

function turned({ x, y }, degrees) {
	const angle = degrees * Math.PI / 180;
	return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}

test("a polar shape is drawn from the C angle G12.1 was given at", () => {
	const rows = seen("G0 X40 C90\nG12.1\nG1 C10 F100\nG13.1\nG1 C180");
	closeTo(rows[0].points.at(-1).x, -10);
	closeTo(rows[0].points.at(-1).y, 20);
	// Its own coordinates are still the program's.
	assert.deepEqual([rows[0].end.x, rows[0].end.y], [40, 10]);
	// After G13.1 the slide stays at hypot(20, 10) and C at 90 + atan2(10, 20), so C180 lands at -hypot(20, 10).
	closeTo(rows[1].points.at(-1).x, -Math.hypot(20, 10));
});

test("the start angle turns the shape without changing its size, time or coordinates", () => {
	const shape = "G1 X40 C-8 F100\nX76\nG3 X76 C8 R8\nG1 X40\nG2 X40 C-8 I0 J-8\nG1 X60 C0";
	const program = c => `G0 X60 Z1\nG0 C${c}\nG12.1\n${shape}\nG13.1\nG0 X90\nM30`;
	const cuts = rows => rows.filter(row => row.lineNumber > 3 && row.lineNumber < 10);
	const times = c => cuts(motion.analyzeChronobladeRange(makeDocument(program(c)), undefined, OPTIONS).rows).map(row => row.timeSeconds);
	const base = cuts(seen(program(0)));
	assert.equal(base.length, 6);
	for (const c of [30, 90, 200, 345, -45]) {
		const rows = seen(program(c));
		cuts(rows).forEach((row, index) => {
			const { points, turnedBy, ...rest } = row, { points: before, ...same } = base[index];
			assert.deepEqual({ ...rest, sourceLine: "" }, { ...same, sourceLine: "" }, `C${c}`);
			assert.equal(turnedBy, (c + 360) % 360);
			points.forEach((point, at) => samePlace(point, turned(before[at], c), `C${c}`));
		});
		// No jump into the shape, in it, or out of it.
		for (let index = 1; index < rows.length; index++) samePlace(rows[index].points[0], rows[index - 1].points.at(-1), `C${c} line ${rows[index].lineNumber}`);
		times(c).forEach((time, index) => closeTo(time, times(0)[index]));
	}
});

test("the same pocket at four angles is four pockets", () => {
	const pocket = c => `G0 X60 C${c}\nG12.1\nG1 X40 C-8 F100\nX60 C0\nG13.1\n`;
	const corners = seen(`G0 X60 Z1\n${[0, 90, 180, 270].map(pocket).join("")}M30`).filter(row => row.end.y === -8).map(row => row.points.at(-1));
	assert.equal(corners.length, 4);
	corners.forEach((corner, index) => samePlace(corner, turned({ x: 20, y: -8 }, index * 90), `pocket ${index + 1}`));
});

test("a Haas G112 and a lathe in radius mode start from their C angle too", () => {
	const haas = dialect.compileMachineCodes("fanucIso", require("../src/MetaMachinePresets").getMachinePresets().find(({ preset }) => preset.id === "haas-ngc-lathe").machine.bindings, "Haas").profile.id;
	samePlace(seen("G0 X60 C30\nG112\nG1 X20 Y-8 F100", { gCodeDialectId: haas }).at(-1).points.at(-1), turned({ x: 20, y: -8 }, 30), "Haas");
	samePlace(seen("G0 X30 C30\nG12.1\nG1 X20 C-8 F100", { machineMode: "latheRadius", xAxisMode: "radius" }).at(-1).points.at(-1), turned({ x: 20, y: -8 }, 30), "radius");
});

test("the start angle is read where the C zero is: work offsets and G50 C", () => {
	const workOffsets = { G54: { c: 20 }, G55: { c: 50 } };
	const end = (source, options) => seen(source, options).find(row => row.end.y === -8).points.at(-1);
	const at = degrees => turned({ x: 20, y: -8 }, degrees);
	const cut = "G12.1\nG1 X40 C-8 F100";
	samePlace(end(`G54 G0 X60 C30\n${cut}`, { workOffsets }), at(50), "G54");
	samePlace(end(`G54 G0 X60 C30\nG55\n${cut}`, { workOffsets }), at(50), "the chuck doesn't turn when G55 is chosen");
	samePlace(end(`G0 X60 C30\nG50 C0\n${cut}`), at(30), "nor when G50 sets C there to 0");
	const rows = seen(`G54 G0 X60 C30\nG55\n${cut}\nX60 C0\nG13.1\nG0 X90`, { workOffsets });
	samePlace(rows.at(-1).points[0], rows.at(-2).points.at(-1), "after G13.1");
	assert.equal(rows.at(-1).end.c, 0, "C30 of G54 is C0 of G55");
});

test("without a C before it, a polar shape starts at C0", () => {
	const row = seen("G0 X60\nG12.1\nG1 X40 C-8 F100").at(-1);
	samePlace(row.points.at(-1), { x: 20, y: -8 }, "no C");
	assert.equal("turnedBy" in row, false);
});

test("a stop inside a polar shape is marked where the tool is", () => {
	const { rows } = motion.analyzeVisionRange(makeDocument("G0 X60 C30\nG12.1\nG1 X40 C-8 F100\nM1\nG1 X60 C0"), undefined, OPTIONS);
	const stop = rows.find(row => row.markerKind === "optionalStop" && row.type === "event");
	samePlace(stop.point, turned({ x: 20, y: -8 }, 30), "M1");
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

// ---- Haas lathes: G112 with X and Y, G107 with Q or R -------------------------
// The programs and what the codes mean are from Haas's lathe operator's manual (NGC,
// 2022), pages 223-224 and 361-364.
const { getMachinePresets } = require("../src/MetaMachinePresets");
const haasLathe = (() => {
	const { machine } = getMachinePresets().find(({ preset }) => preset.id === "haas-ngc-lathe");
	return { ...OPTIONS, gCodeDialectId: dialect.compileMachineCodes(machine.gCodeDialectId, machine.bindings, machine.label).profile.id };
})();
const drawn = (source, options = haasLathe) => motionRows(motion.analyzeVisionRange(makeDocument(source), undefined, options));
const lastPoint = row => { const { x, y, z } = row.points.at(-1); return [x, y, z].map(value => Number(value.toFixed(6))); };

test("on a Haas lathe G112 moves in X and Y, with X as a radius", () => {
	const rows = drawn("G20 G97 G98\nG00 X2.35 C0. Z0.1\nG112\nG0 X-.75 Y.5\nG01 Z0 F10.\nG01 X0.45\nG02 X0.5 Y0.45 R0.05\nG01 Y-0.45\nG02 X0.45 Y-0.5 I-0.05\nG113\nG0 X4.").slice(-7);
	const exitAngle = Math.atan2(-0.5, 0.45);
	const exitPoint = [2 * Math.cos(exitAngle), 2 * Math.sin(exitAngle), 0].map(value => Number(value.toFixed(6)));
	assert.deepEqual(rows.map(lastPoint), [[-0.75, 0.5, 0.1], [-0.75, 0.5, 0], [0.45, 0.5, 0], [0.5, 0.45, 0], [0.5, -0.45, 0], [0.45, -0.5, 0], exitPoint]);
	for (const row of [rows[3], rows[5]]) closeTo(row.distance, 0.05 * Math.PI / 2, 1e-6);
	assert.deepEqual(rows.flatMap(row => row.warnings), []);
	// X as a diameter before it is the same place as X as a radius after it.
	assert.equal(drawn("G98 G0 X40. Z0. C0.\nG112\nG1 X20. Y5. F100.").at(-1).distance, 5);
	assert.deepEqual(lastPoint(drawn("G98 G0 X40. Z0. C0.\nG112\nG1 U-5. V5. F100.\nV-3.").at(-1)), [15, 2, 0], "U and V are steps");
});

test("in polar interpolation the axis a lathe doesn't use is said, not dropped silently", () => {
	const source = "G98 G0 X40. Z0. C0.\nG112\nG1 X20. F100.\nY5.\nC5.\nG113";
	const notes = options => drawn(source, options).flatMap(row => row.warnings.filter(warning => /isn't followed/.test(warning)).map(warning => [row.lineNumber, warning]));
	assert.deepEqual(notes(haasLathe), [[5, "C5. isn't followed: a Haas lathe uses X and Y here, not C."]]);
	assert.deepEqual(notes(OPTIONS), [[4, "Y5. isn't followed: in polar interpolation this machine uses C, not Y. If this program is for a Haas lathe, choose a Haas lathe as the machine."]]);
	assert.deepEqual(lastPoint(drawn(source, OPTIONS).at(-1)), [10, 5, 0], "C is the second axis elsewhere");
});

test("on a Haas lathe G107 takes the cylinder from Q or R, and Y is the distance around it", () => {
	const program = (size, arcs) => `G20 G98 G97\nG0 X4.2 Z-3. C0.\nG107 Y0 C0 ${size}\nG1 X4. F40.\nY-1.\nZ-4.5\nG3 Z-5. Y-0.5 ${arcs[0]}\nG1 Y0.5\nG3 Z-4.5 Y1. ${arcs[1]}\nG1 Z-1.5\nG107\nG0 Z1.`;
	const rows = drawn(program("Q4.", ["J0.5", "K0.5"]));
	assert.deepEqual(rows.flatMap(row => row.warnings), []);
	const around = row => Number(row.points.at(-1).s.toFixed(6));
	const onCylinder = rows.filter(row => row.lineNumber > 3 && row.lineNumber < 11);
	assert.deepEqual(onCylinder.map(row => [around(row), row.points.at(-1).z]), [[0, -3], [-1, -3], [-1, -4.5], [-0.5, -5], [0.5, -5], [1, -4.5], [1, -1.5]]);
	closeTo(onCylinder[1].end.c, -1 / 2 * 180 / Math.PI);
	closeTo(onCylinder[1].timeSeconds, 1.5);
	closeTo(onCylinder[3].timeSeconds, 0.5 * Math.PI / 2 / 40 * 60, 1e-3);
	assert.equal(onCylinder[1].machiningMode, "Cylinder R2");
	assert.equal(rows.at(-1).points.at(-1).s, undefined, "G107 on its own ends it");
	const plain = list => JSON.stringify(list.map(row => [row.lineNumber, lastPoint(row), Number(row.timeSeconds.toFixed(6)), row.warnings]));
	assert.equal(plain(drawn(program("R2.", ["R0.5", "R0.5"]))), plain(rows), "the manual gives the same shape with R");
	assert.match(drawn(program("", ["R0.5", "R0.5"])).find(row => row.lineNumber === 5).warnings.join(" "), /G107 needs an R or Q KAIJU can work out/);
});

test("the bottom bar shows a Haas G107 with its size until G107 on its own", () => {
	const document = makeDocument("G98 G0 X40. Z0. C0.\nG107 C0. Q40.\nG1 Y5. F100.\nG107\nG0 X50.");
	const shown = line => motion.getModalStateAtLine(document, line, haasLathe).modalGroups.find(({ key }) => key === "cylindricalInterpolation")?.code;
	assert.deepEqual([shown(1), shown(2), shown(3), shown(4)], ["G107 Q40", "G107 Q40", undefined, undefined]);
});
