const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getVisionOptions } = require("../src/kaijuVision/options");

const mill = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", referenceFrame: "G53", rapidRate: 6000, workOffsets: { G54: { x: -200, y: -100, z: -300 }, G55: { x: -100, y: -100, z: -300 } } };
const lathe = { ...mill, machineMode: "lathe", xAxisMode: "diameter", workOffsets: { G54: { x: 0, z: -400 } } };
const at = (number, position) => ({ ...mill, referencePositions: { [number]: position } });
const vision = (source, options = mill) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows;
const report = (source, options = mill) => motion.analyzeChronobladeRange(makeDocument(source), undefined, options);
const ends = (rows, line) => rows.filter(row => row.lineNumber === line && row.type === "motion").map(row => row.points.length ? [row.points.at(-1).x, row.points.at(-1).y, row.points.at(-1).z] : undefined);
const START = "G90 G54 G0 X0. Y0. Z5.\n";

// Mitsubishi M700/70 (machining centre) 14.8 and M700V/M70V (lathe) 14.8.
test("G30 goes through the intermediate point to the machine's 2nd, 3rd or 4th reference position", () => {
	const third = { x: -5, y: -6, z: -7 };
	const rows = vision(`${START}G30 P3 X10. Y10. Z50.`, at(3, third));
	assert.deepEqual(ends(rows, 2), [[-190, -90, -250], [-5, -6, -7]]);
	assert.deepEqual(rows.filter(row => row.lineNumber === 2).map(row => row.instruction), ["G30 to intermediate point", "G30 to 3rd reference position"]);
	assert.deepEqual(rows.filter(row => row.lineNumber === 2).map(row => row.motionCode), [0, 0]);
	// No P, or any other P, is the 2nd.
	for (const p of ["", "P2 ", "P0 ", "P1 ", "P5 "]) assert.deepEqual(ends(vision(`${START}G91 G30 ${p}Z0.`, at(2, { z: -20 })), 2), [[-200, -100, -20]], p);
	assert.deepEqual(ends(vision(`${START}G91 G30 P4 Z0.`, at(4, { z: -20 })), 2), [[-200, -100, -20]]);
});

test("the next move starts from the reference position, and both legs are timed as rapids", () => {
	const source = `${START}G91 G30 Z0.\nG90 G0 X20.`;
	const rows = vision(source, at(2, { z: -20 }));
	const next = rows.find(row => row.lineNumber === 3);
	assert.equal(next.points[0].z, -20);
	const { rows: timed, summary } = report(source, at(2, { z: -20 }));
	assert.ok(Math.abs(timed.find(row => /^G30/.test(row.instruction)).timeSeconds - 275 / 6000 * 60) < 1e-6);
	assert.equal(summary.cuttingDistance, 0);
	assert.equal(summary.unknownTimeRows, 0);
});

test("a reference position that isn't set leaves its axis unknown until the program moves it", () => {
	const source = `${START}G91 G30 Z0.\nG90 G0 X20. Y20.\nZ50.\nG1 Z0. F100.`;
	const rows = vision(source);
	const [lost] = rows.filter(row => row.lineNumber === 2);
	assert.equal(lost.instruction, "G30 to 2nd reference position");
	assert.deepEqual(lost.points, []);
	assert.match(lost.warnings[0], /2nd reference position isn't set for Z .*Z isn't known from here/);
	// Nothing is drawn at a Z it doesn't have.
	assert.deepEqual(ends(rows, 3), [undefined]);
	assert.match(rows.find(row => row.lineNumber === 3).warnings[0], /Z isn't known since G30/);
	assert.deepEqual(ends(rows, 4), [undefined]);
	assert.deepEqual(ends(rows, 5), [[-180, -80, -300]]);
	assert.doesNotMatch(JSON.stringify(rows.map(({ start, end, position, point }) => ({ start, end, position, point }))), /null/, "an unknown axis is left out, not sent as null");
	assert.equal(report(source).summary.unknownTimeRows, 3);
});

test("an unknown axis stays unknown through incremental moves, and a machine position finds it again", () => {
	assert.deepEqual(ends(vision(`${START}G91 G30 Z0.\nZ-50.\nG90 X5.`), 4), [undefined]);
	for (const back of ["G53 Z-10.", "G91 G28 Z0."]) {
		const rows = vision(`${START}G91 G30 Z0.\nG90 ${back}\nG90 G0 X5.`);
		assert.equal(ends(rows, 4)[0][2], back.startsWith("G53") ? -10 : 0, back);
	}
	const home = report(`${START}G91 G30 Z0.\nG28 Z0.`);
	assert.deepEqual(home.rows.filter(row => row.lineNumber === 3).map(row => [row.instruction, row.timeSeconds]), [["G28 to machine zero", NaN]], "a home move from an unknown Z has an unknown time");
	// Only the axes in the block, and only those that aren't set.
	const partly = vision(`${START}G91 G30 Y0. Z0.\nG90 G0 Y0.`, at(2, { z: -20 }));
	assert.deepEqual(ends(partly, 2), [[-200, -100, -20], undefined]);
	assert.match(partly.find(row => row.warnings.length).warnings[0], /for Y/);
	assert.deepEqual(ends(vision(`${START}G30\nG1 X5. F100.`), 3), [[-195, -100, -295]], "G30 without axes doesn't move");
});

test("an unresolved P in G30 isn't taken as the 2nd", () => {
	const rows = vision(`${START}G91 G30 P#1 Z0.`, at(2, { z: -20 }));
	assert.deepEqual(ends(rows, 2), [undefined]);
	assert.match(rows.find(row => row.lineNumber === 2).warnings[0], /P#1 couldn't be resolved, so Z isn't known from here/);
	assert.deepEqual(ends(vision(`${START}#1=#0\nG91 G30 P#1 Z0.`, at(2, { z: -20 })), 3), [[-200, -100, -20]], "an empty macro is no P");
});

// Mitsubishi 14.7: example 3 (G28, then G30, then G29 from the new intermediate point).
test("G29 goes to the latest intermediate point, then to its end point", () => {
	const rows = vision(`${START}G28 X1. Z10.\nG30 X20. Z30.\nG29 X40. Z2.`, at(2, { x: -5, z: -7 }));
	assert.deepEqual(ends(rows, 4), [[-180, -100, -270], [-160, -100, -298]]);
	assert.deepEqual(rows.filter(row => row.lineNumber === 4).map(row => row.instruction), ["G29 to intermediate point", "G29 to its end point"]);
	// Each axis has its own, and only the block's axes move.
	const each = vision(`${START}G28 X10.\nG28 Z20.\nG29 Z2.`);
	assert.deepEqual(ends(each, 4), [[0, -100, -280], [0, -100, -298]]);
	// Incremental: from the intermediate point.
	assert.deepEqual(ends(vision(`${START}G28 Z20.\nG91 G29 Z-5.`), 3).at(-1), [-200, -100, -285]);
	// The intermediate point moves with the work offset.
	assert.deepEqual(ends(vision(`${START}G28 X10.\nG55 G29 X20.`), 3), [[-90, -100, -295], [-80, -100, -295]]);
	// Where G30 ends isn't needed to come back from it.
	const back = vision(`${START}G91 G30 Z20.\nG90 G29 Z2.\nG0 X5.`);
	assert.deepEqual(ends(back, 3), [undefined, [-200, -100, -298]], "the move to the intermediate point has an unknown start");
	assert.deepEqual(ends(back, 4), [[-195, -100, -298]]);
});

test("G29 with no reference return before it says so", () => {
	const rows = vision(`${START}G29 X5.`);
	assert.deepEqual(ends(rows, 2), [[-195, -100, -295]]);
	assert.match(rows.find(row => row.lineNumber === 2).warnings[0], /no reference return before it/);
});

test("G27 is a rapid to its position, whatever the mode", () => {
	const rows = vision(`${START}G1 X1. F100.\nG27 X200. Y100.`);
	assert.deepEqual(ends(rows, 3), [[0, 0, -295]]);
	assert.equal(rows.find(row => row.lineNumber === 3).motionCode, 0);
	assert.equal(report(`${START}G1 X1. F100.\nG27 X200. Y100.`).summary.cuttingDistance, 1);
});

test("lathe U and W go through the same moves", () => {
	const rows = vision("G0 X40. Z2.\nG30 U10. W5.\nG29 X50. Z1.", { ...lathe, referencePositions: { 2: { x: -20, z: -30 } } });
	const line2 = rows.filter(row => row.lineNumber === 2).map(row => [row.points.at(-1).x, row.points.at(-1).z]);
	assert.deepEqual(line2, [[25, -393], [-10, -30]], "X is a diameter");
	assert.deepEqual(rows.filter(row => row.lineNumber === 3).map(row => [row.points.at(-1).x, row.points.at(-1).z]), [[25, -393], [25, -399]]);
});

test("lathe V, C and H go home too", () => {
	const turning = { ...lathe, xAxisMode: "diameter", workOffsets: {}, rapidRates: { c: 3600 } };
	const home = block => vision(`G0 X40. Y20. Z5. C270.\n${block}\nG98 G1 X30. F100.\nC360.`, turning);
	assert.ok(ends(home("G28 U0 V0 W0"), 2)[0].every(value => Math.abs(value) < 1e-9));
	for (const block of ["G28 H0", "G53 C0"]) {
		const rows = home(block);
		assert.equal(rows.find(row => row.lineNumber === 2).timeSeconds, 4.5, `${block}: 270 degrees at 3600/min`);
		assert.equal(rows.at(-1).timeSeconds, 216, `${block}: then a full turn`);
	}
	assert.equal(vision("G0 X0 Z5. C90.\nG28 H0", turning).at(-1).timeSeconds, 1.5, "at the centre, too");
	// The machine page has no C reference position.
	const other = vision("G0 X40. Z5. C270.\nG30 H0\nG98 G1 C360. F100.", { ...turning, referencePositions: { 2: { x: 0, z: 0 } } });
	assert.match(other.find(row => row.lineNumber === 2).warnings[0], /doesn't follow C to a reference position/);
	assert.equal(other.at(-1).timeSeconds, 54);
	// Homing C gives no X or Z, so what follows is still the first move.
	assert.equal(report("G28 H0\nG0 X40. Z5. C0\nG98 G1 X30. F100.", turning).summary.unknownTimeRows, 0);
});

test("C comes back from a retract at the angle it left", () => {
	const options = { ...lathe, defaultFeedMode: "perMinute", workOffsets: { G54: { c: 90 } } };
	for (const retract of ["G28 U0", "G53 X0", "G28 U0\nS100"]) {
		const rows = vision(`G0 X60. Z5. C300.\n${retract}\nG1 X50. C300. F100.`, options);
		assert.equal(rows.at(-1).points.length, 2, `${retract}: C doesn't turn`);
		assert.ok(Math.abs(rows.at(-1).timeSeconds - 15) < 1e-9, retract);
		assert.equal(rows.at(-1).start.c, 30, "read as 0 to 360 in machine coordinates");
	}
	const turned = vision("G0 X60. Z5. C300.\nG28 H0", { ...options, rapidRates: { c: 3600 } }).at(-1);
	assert.equal(turned.timeSeconds, 0.5, "machine C30 to C0");
});

test("these blocks are never arcs or feed moves", () => {
	for (const block of ["G30 X5. Y5.", "G29 X5. Y5.", "G27 X5. Y5."]) {
		const document = makeDocument(`${START}G2 X10. Y0. R5. F100.\n${block}`);
		assert.deepEqual([...motion.analyzeArcsInDocument(document, mill).keys()], [1], block);
		const check = motion.createMotionCheck(makeDocument(`G1\n${block}\nM30`), mill, { feed: true });
		["G1", block, "M30"].forEach((line, index) => check.visitLine(index, line));
		assert.deepEqual(check.finish().missingFeeds, [], block);
	}
});

test("#5003 has no value once G30 has left Z unknown", () => {
	const key = "kaijuNC.chronoblade.machineMode";
	configurationValues.set(key, "mill");
	try {
		const trace = buildExecutionTrace(makeDocument("G90 G54 G0 X1. Y2. Z5.\n#1=#5003\nG91 G30 Z0.\n#2=#5003\n#3=#5001\nG90 Z8.\n#4=#5003"), { includeDecompositionData: true });
		const values = Object.fromEntries(trace.executionEntries.flatMap(entry => entry.assignments.map(item => [item.resolvedMacro, item.resolvedValue])));
		assert.deepEqual([values["#1"], values["#3"], values["#4"]], [5, 1, 8]);
		assert.ok(!Number.isFinite(values["#2"]));
	} finally {
		configurationValues.delete(key);
	}
});

test("the machine's reference positions are checked, kept in its file and given to Vision", () => {
	const { id, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const profile = referencePositions => ({ ...base, id: "shop", label: "Shop", machineMode: "mill", referencePositions });
	const read = value => machine.normalizeMachineProfiles([profile(value)])[0].referencePositions;
	assert.deepEqual(read(undefined), {});
	assert.deepEqual(read({ 2: { x: null, z: -20 }, 3: { x: null } }), { 2: { z: -20 } });
	for (const bad of [[], { 1: { z: 0 } }, { 2: { c: 0 } }, { 2: { z: "0" } }, { 2: null }]) assert.throws(() => read(bad), /eference position/, JSON.stringify(bad));
	const file = machine.makeMachineFile(machine.normalizeMachineProfiles([profile({ 2: { z: -20 } })])[0], { includeOffsets: false });
	assert.deepEqual(machine.parseMachineFile(JSON.stringify(file)).machine.referencePositions, { 2: { z: -20 } });

	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile({ 2: { z: -20 } })]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	try {
		assert.deepEqual(getVisionOptions(makeDocument("G0 X0")).referencePositions, { 2: { z: -20 } });
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
});

const reading = (rows, line) => rows.find(row => row.lineNumber === line && row.type === "motion");

// Mitsubishi M700V/M70V lathe 14.6: all the work coordinate systems shift. 10.3: with S, the clamp.
test("lathe G50 X Z makes the current position read as given", () => {
	const rows = vision("G0 X40. Z2.\nG50 X200. Z150.\nG0 X50. Z2.", lathe);
	assert.ok(!rows.some(row => row.lineNumber === 2 && row.type === "motion"), "it isn't a move");
	assert.equal(rows.find(row => row.lineNumber === 2).instruction, "G50 shifts work frames X-160.000 Z-148.000");
	const move = reading(rows, 3);
	assert.equal(move.startLabel, "X200.000 Z150.000");
	assert.deepEqual([move.points[0].x, move.points[0].z], [20, -398], "the tool hasn't moved");
	assert.deepEqual([move.points.at(-1).x, move.points.at(-1).z], [-55, -546]);
	// From machine zero, the usual place for it.
	assert.equal(reading(vision("G0 X40. Z2.\nG28 U0 W0\nG50 X200. Z150.\nG0 X50. Z2.", lathe), 4).startLabel, "X200.000 Z150.000");
});

test("lathe G50 U W add to the current position", () => {
	const rows = vision("G0 X40. Z2.\nG50 U2. W-1.\nG0 X50. Z2.", lathe);
	assert.equal(reading(rows, 3).startLabel, "X42.000 Z1.000");
});

test("lathe G50 and G52 shift C and Y", () => {
	const options = { ...lathe, defaultFeedMode: "perMinute", workOffsets: {} };
	const after = (block, move, start = "G0 X60. Y0 Z5. C270.") => vision(`${start}\n${block}\n${move} F100.`, options).at(-1);
	assert.equal(after("G50 C0", "G1 C360.").timeSeconds, 216, "a full turn");
	assert.equal(after("G50 H-270.", "G1 C360.").timeSeconds, 216);
	assert.equal(after("G52 C270.", "G1 C360.").timeSeconds, 216);
	for (const block of ["G52 Y10.", "G50 Y-10.", "G50 V-10."]) assert.equal(after(block, "G1 Y0").distance, 10, block);
	const event = vision("G0 X60. Z5. C270.\nG50 C0", options).at(-1);
	assert.equal(event.instruction, "G50 shifts work frames C+270.000");
	// A C never given is at 0, so there's nothing to say.
	const first = vision("G0 X60. Z5.\nG50 C0\nG1 C90. F100.", options);
	assert.deepEqual(first.find(row => row.lineNumber === 2).warnings, []);
	assert.equal(first.at(-1).timeSeconds, 54);
	assert.equal(after("G50 C90.", "G1 C90.", "G0 X60. Z5.").timeSeconds, 0);
});

test("moves under an extended work offset say its place isn't known", () => {
	const { rows, summary } = report(`${START}G54.1 P1 G0 X10. Y10.\nX20.\nG54.1 P2 X20. Y10.\nG91 X5.\nG28 X0. Y0.\nG90 G54 G0 X0. Y0.\nX60.`);
	assert.deepEqual(rows.map(row => [row.lineNumber, Number(row.timeSeconds.toFixed(3))]), [[2, NaN], [3, 0.1], [4, NaN], [5, 0.05], [6, NaN], [7, 2.236], [8, 0.6]]);
	assert.equal(summary.unknownTimeRows, 3);
	assert.deepEqual(rows[0].warnings, ["KAIJU doesn't know where G54.1 P1 is: this move is drawn in G54.", "The distance from G54 to G54.1 P1 isn't known."]);
	assert.deepEqual(rows[2].warnings.at(-1), "The distance from G54.1 P1 to G54.1 P2 isn't known.");
	assert.deepEqual(rows[4].warnings, ["The distance from G54.1 P2 to machine coordinates isn't known."]);
	assert.deepEqual(rows.at(-1).warnings, []);
	// The next hole of a cycle can't be in another one either.
	const cycle = vision("G90 G54.1 P1 G0 X0. Y0. Z50.\nG99 G81 X10. Z-5. R2. F100.\nG54.1 P2 X20.").at(-1);
	assert.match(cycle.warnings.join(), /restart the cycle after changing work coordinates/);
});

test("G50 can be a spindle limit, a position set, or both", () => {
	const resolve = source => dialect.resolveGCodeOperations(motion.parseWords(source), lathe).map(match => match.operation).sort();
	const { POSITION_SET, SPINDLE_RPM_LIMIT } = dialect.G_CODE_OPERATIONS;
	assert.deepEqual(resolve("G50 S2000"), [SPINDLE_RPM_LIMIT]);
	assert.deepEqual(resolve("G50 X200. Z150."), [POSITION_SET]);
	assert.deepEqual(resolve("G50 X200. Z150. S2000"), [POSITION_SET, SPINDLE_RPM_LIMIT]);
	assert.deepEqual(resolve("G50.3 P0"), []);
	const timed = report("G0 X40. Z2.\nG50 X200. Z150. S800\nG96 S550\nG0 X100. Z0\nG1 Z-10. F0.1", lathe).rows.at(-1);
	assert.match(timed.spindle, /G96 S550 \[G50 S800\]/);
});

test("at the start of a program, G50 gives the position without shifting anything", () => {
	const rows = vision("G50 X200. Z150. S2000\nG0 X50. Z2.\nG1 Z-5. F0.2", lathe);
	assert.equal(rows[0].instruction, "G50 sets X and Z");
	assert.match(rows[0].warnings[0], /can't shift the work frames: the current X and Z position isn't known yet/);
	assert.equal(reading(rows, 3).points.at(-1).z, -405);
	// Likewise after a G30 to somewhere unknown.
	assert.equal(reading(vision("G0 X40. Z2.\nG30 U0 W0\nG50 X200. Z150.\nG0 X50. Z2.", lathe), 4).startLabel, "X200.000 Z150.000");
});

test("G92 after G28 reads machine zero in the work frame, and in the frame it's given in", () => {
	const rows = vision(`${START}G91 G28 Z0.\nG90 G92 Z100.\nG0 Z50.`);
	assert.deepEqual(ends(rows, 4), [[-200, -100, -50]]);
	const other = vision(`${START}G55\nG92 X0.\nG0 X10.`);
	assert.deepEqual(ends(other, 4), [[-190, -100, -295]]);
});
