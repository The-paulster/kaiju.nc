// Live tools, cylindrical interpolation (G7.1) and the current cutting mode.
// The two programs and their shapes are the examples in Mitsubishi's M700V Series
// lathe programming manual, section 6.9.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { loadRenderer, runVision } = require("./example-webview-harness");

const OPERATIONS = dialect.G_CODE_OPERATIONS;
const LATHE = {
	machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "dmgMori", defaultFeedMode: "perRev",
	rapidRate: 10000, samples: 96
};
const G19_EXAMPLE = [
	"G98 S1000 M13", "M45", "G0 X40. Z0 C0", "G19 C0 Z0", "G07.1 C20.", "G41", "G01 Z-10. C80. F150", "Z-25. C90.", "Z-80. C225",
	"G03 Z-75. C270. R55.", "G01 Z-25", "G02 Z-20. C280. R80.", "G01 C360.", "G40", "G07.1 C0"
];
// The radius makes a degree 1 mm.
const G18_EXAMPLE = [
	"G98 S1000 M13", "M45", "G0 X114.598 Z100. C0", "G18 W0 H0", "G07.1 C57.2958", "G01 Z120. C0 F250", "C30.", "G03 Z90. C60. R30.",
	"G01 Z70.", "G02 Z60. C70. R10.", "G01 C150.", "G07.1 C0"
];

const modal = (lines, line = lines.length - 1, options = LATHE) => motion.getModalStateAtLine(makeDocument(lines.join("\n")), line, options);
const codes = (...args) => modal(...args).modalGroups.map(entry => entry.code);
const rows = (lines, options = LATHE) => motion.analyzeVisionRange(makeDocument(lines.join("\n")), undefined, { ...options }).rows.filter(row => row.type === "motion");
const lastRow = (lines, options) => rows(lines, options).at(-1);
// A program already cutting on a 20 mm radius cylinder, in Z-C (G18).
const onCylinder = (...lines) => ["G98 S1000 M13", "M45", "G0 X40. Z0 C0", "G18", "G7.1 C20.", "F100.", ...lines];
const near = (actual, expected, tolerance = 1e-3) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);
const around = degrees => degrees * Math.PI / 180 * 20;

test("M13 and M14 are the live tool on DMG MORI lathes only", () => {
	const bound = (id, mode) => dialect.getGCodeDialectProfile(id).bindings[mode][OPERATIONS.LIVE_TOOL_CLOCKWISE];
	assert.equal(bound("dmgMori", "lathe").code, 13);
	assert.equal(bound("fanucIso", "lathe"), null);
	assert.equal(bound("dmgMori", "mill"), null);
	assert.equal(dialect.getGCodeDialectProfile("fanucIso").bindings.lathe[OPERATIONS.CYLINDRICAL_INTERPOLATION].code, 7.1);
	assert.equal(dialect.getGCodeDialectProfile("fanucIso").bindings.mill[OPERATIONS.CYLINDRICAL_INTERPOLATION], null);
});

test("a machine's own use of M13 or G7.1 takes the code", () => {
	const { bindings } = dialect.compileMachineCodes("dmgMori", { lathe: { [OPERATIONS.COOLANT_FLOOD]: { code: 13, letter: "M" } } }, "Mine").profile;
	assert.equal(bindings.lathe[OPERATIONS.LIVE_TOOL_CLOCKWISE], null);
});

test("the live tool is on the bar until it stops", () => {
	assert.ok(codes(["M13"]).includes("M13"));
	assert.ok(!codes(["M13", "M5"]).includes("M13"));
	assert.ok(codes(["M13", "M5"]).includes("M05"));
	assert.ok(codes(["M3 S500", "M13"]).includes("M03"), "the spindle keeps its own entry");
	const { profile } = dialect.compileMachineCodes("dmgMori", { lathe: { [OPERATIONS.LIVE_TOOL_STOP]: { code: 15, letter: "M" } } }, "With a stop");
	const options = { ...LATHE, gCodeDialectId: profile.id };
	assert.ok(codes(["M13", "M5"], 1, options).includes("M13"), "a live tool with its own stop keeps going");
	assert.ok(!codes(["M13", "M15"], 1, options).includes("M13"));
});

test("the main spindle's limits don't cap the live tool, in a move or its corner", () => {
	const live = ["G50 S2500", "G97 S500 M3", "G0 X40. Z0", "M5", "S8000 M13", "G99 G1 Z-10.,R1. F.1", "X60."];
	const run = lines => motion.analyzeChronobladeRange(makeDocument(lines.join("\n")), undefined, { ...LATHE, maxSpindleRpm: 4000 }).rows.filter(row => row.type === "motion").slice(-3);
	const [move, corner] = run(live);
	near(move.timeSeconds, 9 / 800 * 60, 1e-9);
	near(corner.timeSeconds, Math.PI / 2 / 800 * 60, 1e-3);
	assert.equal(move.rpmUsed, "8000.000");
	near(run(live.map(line => line.replace("S8000 M13", "S8000 M3")))[0].timeSeconds, 9 / 250 * 60, 1e-9);
});

test("a live tool's S is RPM, also after G96, and feed per rev is of the live tool", () => {
	const time = (...lines) => lastRow(["G0 X40. Z0", ...lines]).timeSeconds;
	near(time("G96 S200 M3", "M5", "G99", "S1000 M13", "G1 Z-10. F.1"), 6);
	near(time("G97 S500 M3", "G99 M13", "G1 Z-10. F.1"), 12, 1e-6);
	near(time("G99", "S1000 M13", "M5", "G97 S500 M3", "G1 Z-10. F.1"), 12, 1e-6);
	near(time("G97 S500 M3", "S1000 M13", "G98", "G1 Z-10. F100."), 6);
	near(time("G97 S500 M3", "S1000 M13", "M3", "G99", "G1 Z-10. F.1"), 12, 1e-6);
	const hover = lastRow(["G96 S200 M3", "G0 X40. Z0", "S1000 M13", "G98 G1 Z-10. F100."]);
	assert.ok(!hover.warnings.some(warning => /CSS|RPM/.test(warning)), hover.warnings.join());
});

test("the mode follows the program, from the first time it isn't just turning", () => {
	const program = ["G0 X40. Z0", "M3 S500", "M13", "M45", "G12.1", "G13.1", "G7.1 C20.", "G7.1 C0", "M46", "M3"];
	const shown = program.map((line, index) => modal(program, index).machiningMode);
	assert.deepEqual(shown, [undefined, undefined, "Live tool", "C-axis", "Polar", "C-axis", "Cylinder R20", "C-axis", "Live tool", "Turning"]);
	assert.deepEqual(modal(program, 6).modalGroups[0], { key: "machiningMode", code: "Cylinder R20", label: "Cutting mode" });
	assert.ok(!modal(program, 1).modalGroups.some(entry => entry.key === "machiningMode"));
	assert.equal(modal(["M45", "G7.1 C20."], 1, { ...LATHE, machineMode: "mill", gCodeDialectId: "fanucIso" }).machiningMode, undefined);
	const moves = rows(["M3 S500", "G0 X40. Z0", "Z5.", "M45", "G0 C10.", "M46", "G0 Z0"]).map(row => row.machiningMode);
	assert.deepEqual(moves, [undefined, "C-axis", "Turning"]);
});

test("G7.1 shows its radius on the bar, and C0 takes it off", () => {
	const program = onCylinder("G7.1 C0");
	assert.ok(codes(program, 4).includes("G7.1 C20"));
	assert.ok(!codes(program).some(code => code.startsWith("G7.1")));
	assert.equal(rows(["M45", "G0 X40. Z0 C0", "C5.", "G7.1 C20.", "G7.1 C0"]).length, 1, "its C isn't a move");
});

test("a line is straight on the unrolled surface, and F is along it", () => {
	const row = lastRow(onCylinder("G1 Z-30. C90."));
	const length = Math.hypot(30, around(90));
	near(row.timeSeconds, length / 100 * 60);
	near(row.distance, length, 0.02);
	near(row.points[0].s, 0);
	near(row.points.at(-1).s, around(90));
	for (const point of row.points) near(point.s, -point.z / 30 * around(90));
	near(row.points.at(-1).x, 0);
	near(Math.abs(row.points.at(-1).y), 20);
});

test("G18 and G19 arcs turn as in the manual's examples", () => {
	const g19 = rows(G19_EXAMPLE);
	const g03 = g19.find(row => row.motionCode === 3), g02 = g19.find(row => row.motionCode === 2);
	near(g03.points[0].s, around(225));
	near(g03.points.at(-1).s, around(270));
	// The corner at Z-80 is rounded off, and not cut away from outside it.
	for (const point of g03.points) assert.ok(point.z >= -80.001 && point.z <= -74.999, String(point.z));
	const bulge = row => {
		const [a, b, m] = [row.points[0], row.points.at(-1), row.points[Math.floor(row.points.length / 2)]];
		return Math.sign((b.z - a.z) * (m.s - a.s) - (b.s - a.s) * (m.z - a.z));
	};
	const g18 = rows(G18_EXAMPLE);
	const g18Arcs = g18.filter(row => row.motionCode > 1);
	assert.equal(g18Arcs.length, 2);
	for (const row of [g03, g02, ...g18Arcs]) assert.deepEqual(row.warnings.filter(warning => !/compensation/.test(warning)), []);
	// Round its centre: Z90 C30 for the first, Z70 C70 for the second.
	for (const point of g18Arcs[0].points) near(Math.hypot(point.z - 90, point.s - 30), 30, 0.01);
	for (const point of g18Arcs[1].points) near(Math.hypot(point.z - 70, point.s - 70), 10, 0.01);
	assert.notEqual(bulge(g18Arcs[0]), bulge(g18Arcs[1]));
	assert.notEqual(bulge(g03), bulge(g18Arcs[0]), "G19's axes are the other way round");
	near(g18Arcs[0].timeSeconds, Math.PI / 2 * 30 / 250 * 60, 0.01);
});

test("an arc needs R and a plane with Z", () => {
	const warnings = (...lines) => lastRow(onCylinder(...lines)).warnings.join();
	assert.match(warnings("G1 C10.", "G3 Z-10. C30. I5. K0"), /needs R/);
	assert.match(warnings("G1 C10.", "G17", "G3 Z-10. C30. R20."), /Z-C plane/);
	assert.match(warnings("G1 C10.", "G3 Z-50. C30. R2."), /Illegal arc|radius/i);
	assert.equal(warnings("G1 C10.", "G3 Z-10. C30. R20."), "");
	const document = makeDocument(onCylinder("G1 C10.", "G3 Z-10. C30. I5. K0").join("\n"));
	assert.match([...motion.analyzeArcsInDocument(document, LATHE).values()].at(-1).validation.message, /needs R/, "Alert has the same finding");
	assert.ok([...motion.analyzeArcsInDocument(makeDocument(G19_EXAMPLE.join("\n")), LATHE).values()].every(arc => arc.validation.valid !== false));
});

test("feed per minute is forced, and the feed mode, feed and plane come back", () => {
	const program = ["M45 S1000 M13", "G0 X40. Z0 C0", "G99 G1 Z-1. F.2", "G19", "G18", "G7.1 C20.", "G1 C90.", "G1 C180. F100.", "G7.1 C0", "G1 Z-11."];
	const all = rows(program);
	const at = line => all.find(row => row.lineNumber === line);
	assert.ok(at(7).warnings.some(warning => /Feed is unknown/.test(warning)), "it needs an F");
	near(at(8).timeSeconds, around(90) / 100 * 60);
	near(at(10).timeSeconds, 10 / (0.2 * 1000) * 60);
	assert.ok(codes(program, 6).includes("G98"));
	assert.ok(codes(program, 9).includes("G99"));
	const perMinute = ["M45 S1000 M13", "G0 X40. Z0 C0", "G98 G1 Z-1. F100.", "G18", "G7.1 C20.", "G1 C90. F50.", "G7.1 C0", "G1 Z-11."];
	near(rows(perMinute).at(-1).timeSeconds, 10 / 50 * 60, 1e-6);
	assert.ok(codes(onCylinder("G17", "G7.1 C0")).includes("G18"));
});

test("C isn't wrapped or sent the shorter way on the cylinder", () => {
	const options = { ...LATHE, cAxisTravel: "shortest", cAxisCoordinates: "wrapped" };
	const program = onCylinder("G1 C350.", "C10.", "C370.", "G7.1 C0", "G0 C20.");
	const all = rows(program, options);
	near(all[1].points[0].s - all[1].points.at(-1).s, around(340));
	near(all[2].points.at(-1).s - all[2].points[0].s, around(360));
	assert.equal(all[2].end.c, 370);
	assert.equal(all[3].start.c, 10, "wrapped again afterwards");
});

test("an unknown radius has no time and says why", () => {
	const row = lastRow(["G98 S1000 M13", "M45", "G0 X40. Z0 C0", "G18", "G7.1 C#500", "G1 C90. F100."]);
	assert.ok(!Number.isFinite(row.timeSeconds));
	assert.match(row.warnings.join(), /radius isn't known/);
	assert.equal(row.points[0].s, undefined);
	assert.equal(row.machiningMode, "Cylinder");
});

test("corner rounding isn't worked out on the cylinder", () => {
	assert.match(rows(onCylinder("G1 Z-10.,R2.", "G1 C90.")).map(row => row.warnings.join()).join(), /cylindrical interpolation/);
});

test("Sense reads a cylinder arc's radius and length, and no angle", () => {
	const estimateLast = (code, ...lines) => {
		const document = makeDocument(onCylinder(...lines).join("\n"));
		return motion.estimateMotionAtLine(document, document.lineCount - 1, { code }, LATHE);
	};
	const { geometry, machiningMode } = estimateLast(3, "G1 C10.", "G3 Z-10. C30. R20.");
	assert.equal(geometry.kind, "arc");
	assert.equal(geometry.plane, "CZ");
	near(geometry.radius, 20);
	assert.equal(geometry.angles, undefined);
	assert.equal(machiningMode, "Cylinder R20");
	assert.equal(estimateLast(1, "G1 Z-10. C30.").geometry.kind, "rotary");
});

function openPage(lines, rawOptions = {}) {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	const document = makeDocument(lines.join("\n"));
	const options = { ...getVisionOptions(document, rawOptions), ...LATHE };
	const result = motion.analyzeVisionRange(document, undefined, options);
	const html = loadRenderer("src/kaijuVision/webview.js", "renderVisionHtml")(document, "whole", { ...options, renderer: "canvas" }, result);
	const page = runVision(html);
	return { html, page, run: code => vm.runInContext(code, page.context) };
}

test("Vision's unrolled plane is offered with cylinder moves, and shows only those", () => {
	const option = /<option value="unrolled"/;
	assert.doesNotMatch(openPage(["G0 X40. Z0", "G1 Z-10. F.1"]).html, option);
	const { html, page, run } = openPage(G19_EXAMPLE, { plane: "unrolled" });
	assert.match(html, /<option value="unrolled" selected/);
	run("dualView = false; planeSelect.value = 'unrolled'; renderFrame();");
	page.flush();
	const shown = JSON.parse(run("JSON.stringify(getProjectedPlaneData('unrolled', planes.unrolled).rows.map(row => ({ line: row.lineNumber, end: row.projectedEnd })))"));
	assert.deepEqual(shown.map(row => row.line), [7, 8, 9, 10, 11, 12, 13]);
	near(Math.abs(shown[0].end.x), 10);
	near(shown[0].end.y, -around(80));
	near(shown.at(-1).end.y, -around(360));
	page.assertDrawn();
});

test("a program with no cylinder moves left opens in the machine's own plane", () => {
	const { html, page } = openPage(["G0 X40. Z0", "G1 Z-10. F.1"], { plane: "unrolled" });
	assert.notEqual(page.data.options.plane, "unrolled");
	assert.match(html, new RegExp(`<option value="${page.data.options.plane}" selected`));
});

test("Vision says a move's mode in its tooltip and the playback readout", () => {
	const { run } = openPage(G19_EXAMPLE);
	const tooltip = line => run(`(() => { const row = data.rows.find(row => row.lineNumber === ${line} && row.points); return makePointHoverHtml(row.end, row); })()`);
	assert.match(tooltip(7), /Cylinder R20/);
	assert.doesNotMatch(openPage(["G0 X40. Z0", "G1 Z-10. F.1"]).run("makePointHoverHtml(data.rows.find(row => row.points).end, data.rows.find(row => row.points))"), /Turning/);
});
