const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
require("../src/MetaCycleMacro");

const mill = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", referenceFrame: "G53", rapidRate: 6000, workOffsets: { G54: { x: -200, y: -100, z: -300 } } };
const lathe = { ...mill, machineMode: "lathe", xAxisMode: "diameter", workOffsets: { G54: { x: 0, z: -400 } } };
const vision = (source, options = mill) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test.beforeEach(() => {
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });
});

test("lathe multiple repetitive cycles run on their own line, and the shape's lines aren't moves", () => {
	const program = `G18 G21 G99 G97 S1000 M3
G0 X52. Z2.
G71 U2. R1.
G71 P10 Q20 U0.5 W0.1 F0.25
N10 G0 X20.
G1 Z-30. F0.15
N20 X50.
G70 P10 Q20
G0 X22. Z5.
G76 P020060 Q100 R0.05
G76 X17.8 Z-25. P1100 Q350 F2.
G0 X100.`;
	const rows = vision(program, lathe);
	const moves = line => rows.filter(row => row.lineNumber === line && row.type === "motion");
	for (const line of [3, 5, 6, 7, 10]) assert.equal(moves(line).length, 0, `line ${line} doesn't move the tool`);
	for (const line of [4, 8, 11]) assert.ok(moves(line).length && moves(line).every(row => row.cycleId), `line ${line} cuts`);
	assert.ok(!rows.some(row => row.notSimulated));
	// The tool is back at the threading start point, as after the real cycle.
	const [after] = moves(12);
	assert.deepEqual([after.start.x, after.start.z], [22, 5]);
	const report = motion.analyzeChronobladeRange(makeDocument(program), undefined, lathe);
	assert.equal(report.summary.unknownTimeRows, 0);
});

test("G68, G51, G51.1 and G16 are applied: no phantom move, and valid moves have no unapplied warning", () => {
	for (const [on, off] of [["G68 X50. Y50. R90.", "G69"], ["G51 X0. Y0. P50000", "G50"], ["G51.1 X0.", "G50.1 X0."], ["G16", "G15"]]) {
		const rows = vision(`G90 G54 G0 X0. Y0. Z5.\n${on}\nG1 X10. Y0. F100.\n${off}\nG1 X20. Y0.`);
		assert.ok(!rows.some(row => row.lineNumber === 2 && row.type === "motion"), `${on} doesn't move`);
		const during = rows.find(row => row.lineNumber === 3 && row.type === "motion");
		assert.doesNotMatch(during.warnings.join(" "), /doesn't apply it yet/, on);
		const afterOff = rows.find(row => row.lineNumber === 5 && row.type === "motion");
		assert.doesNotMatch(afterOff.warnings.join(" "), /is on/, `${off} turns it off`);
	}
});

test("a tilted plane (G68.2) is no move, maps Vision points into 3D, and G69 ends it", () => {
	const rows = vision("G90 G54 G0 X50. Y50. Z100.\nG68.2 X0. Y0. Z40. I0. J45. K0.\nG53.1\nG0 X10. Y10. Z0.\nG69\nG0 X20.");
	const moves = rows.filter(row => row.type === "motion");
	assert.equal(moves[0].lineNumber, 4);
	// P0 I0 J45 K0 rotates about X by 45 deg around (0,0,40), plus G54 offset (-200, -100, -300)
	const s = Math.SQRT1_2 * 10;
	assert.ok(Math.abs(moves[0].points.at(-1).x - (-200 + 10)) < 1e-6);
	assert.ok(Math.abs(moves[0].points.at(-1).y - (-100 + s)) < 1e-6);
	assert.ok(Math.abs(moves[0].points.at(-1).z - (-300 + 40 + s)) < 1e-6);
	assert.equal(moves[1].lineNumber, 6);
	assert.equal(moves[1].end.x, 20);
	const notes = line => rows.filter(row => row.lineNumber === line).flatMap(row => row.warnings).join(" ");
	assert.doesNotMatch(notes(4), /doesn't apply it yet/);
	const status = line => motion.getModalStateAtLine(makeDocument("G68.2 X0. Y0. Z40.\nG69"), line, mill).modalGroups.find(group => group.key === "rotation")?.shortLabel;
	assert.deepEqual([status(0), status(1)], ["Tilted plane", undefined]);
});

test("Haas pocket and engraving codes are no moves, and the tool's place after them is unknown", () => {
	const options = millPreset("haas-ngc-mill");
	const head = "G20 G90 G17 G54\nG0 X1. Y1. Z.1 S3000 M3\n";
	for (const [code, unknown] of [["G150 P1000 G41 J0.35 K0.01 Z-0.5 R0.1 D1 F15.", "xyz"], ["G47 P0 X2. Y2. I0. J.25 R.05 Z-.01 F15.", "xyz"], ["G12 I.5 Z-.2 D1 F15.", "z"], ["G13 I.5 K1. Q.25 Z-.2 D1 F15.", "z"]]) {
		const source = `${head}${code}\nG0 X3.\nG0 X4. Y4. Z1.\nG0 X5.`;
		const rows = vision(source, options);
		assert.deepEqual(rows.filter(row => row.lineNumber === 3).map(row => [row.type === "motion", row.markerKind, row.position?.x]), [[false, "notSimulated", 1]], code);
		const after = rows.find(row => row.lineNumber === 4 && row.type === "motion");
		for (const axis of "xyz") assert.equal(Number.isFinite(after.start[axis]), !unknown.includes(axis), `${code} leaves ${axis}`);
		const last = rows.find(row => row.lineNumber === 6);
		assert.deepEqual([last.start.x, last.end.x, last.end.y, last.end.z], [4, 5, 4, 1], "known again once it is given");
		const report = motion.analyzeChronobladeRange(makeDocument(source), undefined, options);
		assert.ok(report.rows.some(row => row.lineNumber === 3 && row.notSimulated && Number.isNaN(row.timeSeconds)), `${code} takes time KAIJU can't tell`);
	}
	const holes = block => vision(`${head}G81 G98 Z-.5 R.1 F9. L0\n${block}\nX3. Y3.\nG80`, options);
	const moves = (rows, line) => rows.filter(row => row.lineNumber === line && row.type === "motion");
	const circle = holes("G70 I2. J0. L6");
	assert.deepEqual([3, 4, 5].map(line => moves(circle, line).filter(row => row.instruction === "G1").length), [0, 6, 1], "a bolt circle makes its holes, and the cycle stays on");
	// Haas gives G70 no X or Y, so KAIJU doesn't guess what they would do.
	const unsure = holes("G70 X1. Y1. I2. J0. L6");
	assert.equal(moves(unsure, 4).length, 0);
	assert.match(unsure.filter(row => row.lineNumber === 4).flatMap(row => row.warnings).join(), /X, Y aren't words bolt_circle_cycle_haas reads/);
});

test("Hurco's rigid tapping is a cycle that stays on, in place of the one before it", () => {
	const options = millPreset("hurco-isnc-mill");
	const source = "G21 G90 G17 G54\nG0 X0. Y0. Z5.\nG98 G81 X5. Z-3. R2. F100.\nG98 G84.2 X10. Y10. Z-12. R5. F800.\nX30.\nG80\nG0 X40.\nG99 G84.3 X50. Z-12. R2. F800.\nG80\nG0 X60.";
	const rows = vision(source, options);
	const kinds = line => rows.filter(row => row.lineNumber === line).map(row => row.notSimulated ? "cycle" : row.type);
	assert.deepEqual([4, 5, 7, 8].map(kinds), [["cycle"], ["cycle"], ["motion"], ["cycle"]]);
	const at = line => rows.find(row => row.lineNumber === line && row.type === "motion").start;
	assert.deepEqual([at(7).x, at(7).y, at(7).z], [30, 10, 5]);
	assert.deepEqual([at(10).x, Number.isFinite(at(10).z)], [50, false], "after G99 it is at R");
});

test("a code the machine doesn't have is still drawn as the move that is on, and says so", () => {
	const notes = (block, options = mill) => vision(`G21 G90 G54 G0 X0. Y0. Z5.\n${block}`, options).filter(row => row.lineNumber === 2 && row.type === "motion").map(row => [row.end.x, /doesn't know (.+) on this machine/.exec(row.warnings.join(" "))?.[1]]);
	assert.deepEqual(notes("G0 G110 X1. Y1."), [[1, "G110"]]);
	assert.deepEqual(notes("G150 G47 X2."), [[2, "G150 and G47"]]);
	assert.deepEqual(notes("G1 G41 G61 X3. F100."), [[3, undefined]]);
	assert.deepEqual(notes("G77 X4.", millPreset("haas-ngc-mill")), [], "a cycle there");
});

test("G52 shifts every work frame and G52 X0. cancels it", () => {
	const rows = vision("G90 G54 G0 X0. Y0. Z5.\nG52 X100.\nG0 X0.\nG55 G0 X0.\nG54 G52 X0.\nG0 X0.", { ...mill, workOffsets: { G54: { x: -200 }, G55: { x: -500 } } });
	assert.match(rows.find(row => row.lineNumber === 2).instruction, /G52 shifts work frames X\+100/);
	close(rows.find(row => row.lineNumber === 3).points.at(-1).x, -100);
	close(rows.find(row => row.lineNumber === 4).points.at(-1).x, -400, "the shift applies to G55 too");
	close(rows.find(row => row.lineNumber === 6).points.at(-1).x, -200);
});

test("G92 makes the current position read as the programmed value", () => {
	const rows = vision("G90 G54 G0 X0. Y0. Z5.\nG92 X100.\nG0 X110.");
	const move = rows.find(row => row.lineNumber === 3);
	close(move.distance, 10);
	close(move.points.at(-1).x, -190);
	const early = vision("G92 X100.\nG90 G54 G0 X0. Y0. Z5.");
	assert.match(early[0].warnings[0], /current X position isn't known yet/);
});

test("as written, M98 and G65 calls aren't followed: no phantom move, unknown time", () => {
	const program = "G90 G54 G0 X0. Y0. Z5.\nM98 P1000\nG65 P9000 A10.\nG0 X5.";
	const rows = vision(program);
	assert.deepEqual(rows.filter(row => row.markerKind === "notSimulated").map(row => row.lineNumber), [2, 3]);
	assert.match(rows.find(row => row.lineNumber === 3).warnings[0], /G65 Macro call: followed in Trace mode/);
	const report = motion.analyzeChronobladeRange(makeDocument(program), undefined, mill);
	assert.equal(report.summary.unknownTimeRows, 2);
});

test("profiles bind the transforms only on mills; shared operations on both", () => {
	const profile = dialect.getGCodeDialectProfile("fanucIso");
	const ops = dialect.G_CODE_OPERATIONS;
	for (const [operation, code] of [[ops.ROTATION_ON, 68], [ops.ROTATION_OFF, 69], [ops.SCALING_ON, 51], [ops.SCALING_OFF, 50], [ops.MIRROR_ON, 51.1], [ops.MIRROR_OFF, 50.1], [ops.POLAR_COORDINATES_ON, 16], [ops.POLAR_COORDINATES_OFF, 15]]) {
		assert.equal(profile.bindings.mill[operation].code, code, operation);
		assert.equal(profile.bindings.lathe[operation], null, `${operation} stays unbound on lathes`);
	}
	for (const [operation, code, letter] of [[ops.LOCAL_COORDINATE_SHIFT, 52, "G"], [ops.REFERENCE_CHECK, 27, "G"], [ops.REFERENCE_RETURN, 28, "G"], [ops.RETURN_FROM_REFERENCE, 29, "G"], [ops.REFERENCE_RETURN_OTHER, 30, "G"], [ops.SUBPROGRAM_CALL, 98, "M"], [ops.MACRO_CALL, 65, "G"]]) {
		for (const mode of ["mill", "lathe"]) {
			assert.equal(profile.bindings[mode][operation].code, code, `${mode} ${operation}`);
			assert.equal(profile.bindings[mode][operation].letter, letter);
		}
	}
	// Lathe G50 is both the spindle limit and the position set, G92 on mills.
	assert.equal(profile.bindings.lathe[ops.SPINDLE_RPM_LIMIT].code, 50);
	assert.equal(profile.bindings.lathe[ops.POSITION_SET].code, 50);
	assert.equal(profile.bindings.mill[ops.POSITION_SET].code, 92);
});

async function notes(source, mode = "mill", dialectId = "fanucIso") {
	const document = makeDocument(source, { uri: `recognised-${Math.random()}.nc` });
	await machine.setMachineMode(document, mode);
	await machine.setGCodeDialect(document, dialectId);
	let warnings = [];
	updateDiagnostics(document, { set(_uri, values) { warnings = values; }, delete() {} });
	return warnings.filter(warning => warning.code === "notSimulated");
}

test("Alert notes recognised-but-not-simulated blocks as a hint (no squiggle), and can be turned off", async () => {
	const haasDialect = millPreset("haas-ngc-mill").gCodeDialectId;
	const found = await notes("G90 G0 X0. Y0. Z5.\nG12 I5. Z-2. F100.\nG52 X10.\nM98 P1000", "mill", haasDialect);
	assert.deepEqual(found.map(note => note.range.start.line), [1], "G52 is simulated and Trace follows M98, so they get no note");
	assert.equal(found[0].severity, 3, "a Hint: the message shows on hover without a squiggle");
	assert.deepEqual(await notes("G71 U2. R1.\nG71 P10 Q20 U0.5 W0.1 F0.25", "latheDiameter"), [], "a lathe's cycles are simulated");
	configurationValues.set("kaijuNC.alerts.notSimulated.enabled", false);
	try {
		assert.deepEqual(await notes("G12 I5. Z-2. F100.", "mill", haasDialect), []);
	} finally {
		configurationValues.delete("kaijuNC.alerts.notSimulated.enabled");
	}
});

// ---- Lathe cycles that stay on -----------------------------------------------
const { getMachinePresets } = require("../src/MetaMachinePresets");
const presetOptions = id => {
	const { machine: preset } = getMachinePresets().find(item => item.preset.id === id);
	return { ...lathe, workOffsets: {}, referenceFrame: undefined, gCodeDialectId: dialect.compileMachineCodes(preset.gCodeDialectId, preset.bindings, preset.label).profile.id };
};
const millPreset = id => ({ ...presetOptions(id), machineMode: "mill", xAxisMode: undefined });
const LATHE_PRESETS = ["fanuc-lathe-a", "haas-ngc-lathe", "dn-lynx-lathe"];
const HEAD = "G18 G21 G99\nT0101\nG97 S1200 M3\n";

// Each block's outcome after the header: "cycle", the move's end, or nothing.
function outcomes(source, options) {
	const rows = vision(HEAD + source, options);
	return source.split("\n").map((text, index) => {
		const own = rows.filter(row => row.lineNumber === index + 4 && (row.type === "motion" || row.notSimulated));
		if (own.length && own.every(row => row.cycleId || row.notSimulated)) return "cycle";
		assert.ok(own.length <= 1, text);
		if (!own.length) return "";
		return own[0].notSimulated ? "cycle" : `${own[0].instruction} ${["x", "z", "c"].filter(axis => own[0].end[axis] !== undefined).map(axis => `${axis.toUpperCase()}${own[0].end[axis]}`).join(" ")}`;
	});
}

test("lathe drilling cycles aren't drawn as rapids through the part, and leave the tool over the hole", () => {
	for (const options of [lathe, { ...lathe, gCodeDialectId: "dmgMori" }, ...LATHE_PRESETS.map(presetOptions)]) {
		assert.deepEqual(outcomes("G0 X40. Z5.\nG83 X0. Z-45. R0. Q8000 F0.2\nX10.\nG80\nG0 Z100.", { ...options, workOffsets: {} }), ["", "cycle", "cycle", "", "G0 X10 Z100"]);
	}
	const source = "G0 X55. Z5.\nG83 X0. Z-45. R0. Q8000 F0.2\nG0 Z100.";
	const report = motion.analyzeChronobladeRange(makeDocument(HEAD + source), undefined, lathe);
	assert.equal(report.summary.unknownTimeRows, 0);
	assert.deepEqual(report.rows.filter(row => row.type === "motion" && !row.cycleId).map(row => row.distance), [95]);
});

test("a side cycle drills along X at each Z and C position", () => {
	const side = "G0 X55. Z5.\nG87 Z-15. C0. X30. R0. Q3000 F0.1\nC90.\nW-10.\nG0 X80.";
	assert.deepEqual(outcomes(side, presetOptions("fanuc-lathe-a")), ["", "cycle", "cycle", "cycle", "G0 X80 Z-25 C90"]);
	assert.deepEqual(outcomes("G0 X55. Z5.\nG87 Z-15. C0. X30. F0.1 \nH30. K3\nG0 X80.", presetOptions("fanuc-lathe-a")).at(-1), "G0 X80 Z-15 C90", "each repeat takes the step again");
});

test("single turning, threading and facing passes stay on and end where they start", () => {
	for (const id of LATHE_PRESETS) {
		const options = presetOptions(id);
		assert.deepEqual(outcomes("G0 X62. Z2.\nG90 X56. Z-40. F0.25\nX52.\nU-14.\nG0 X100.", options), ["", "cycle", "cycle", "cycle", "G0 X100 Z2"], id);
		assert.deepEqual(outcomes("G0 X55. Z5.\nG92 X49.4 Z-30. F1.5\nX49.\nG1 Z0. F0.2", options), ["", "cycle", "cycle", "G1 X55 Z0"], id);
		assert.deepEqual(outcomes("G0 X62. Z2.\nG94 X0. Z-1. F0.2\nZ-2.\nG0 Z50.", options), ["", "cycle", "cycle", "G0 X62 Z50"], id);
	}
});

test("only a block that gives a position runs the lathe cycle that is on", () => {
	const options = presetOptions("fanuc-lathe-a");
	assert.deepEqual(outcomes("G0 X62. Z2.\nG90 X56. Z-40. F0.25\nG4 X1.\nM8\nF0.3\nG50 S2000\nX52.\nG0 X100.", options), ["", "cycle", "", "", "", "", "cycle", "G0 X100 Z2"]);
	const rows = vision(`${HEAD}G0 X62. Z2.\nG90 X56. Z-40. F0.25\nG28 U0. W0.\nT0202\nX52.`, options);
	assert.ok(!rows.some(row => row.cycleId && row.lineNumber === 6), "a reference return isn't a pass");
	assert.match(rows.find(row => row.notSimulated && row.lineNumber === 8).warnings.join(), /needs both X and Z/, "it doesn't end the cycle, but the cycle has forgotten its Z");
	assert.deepEqual(outcomes("G0 X62. Z2.\nG90 X56. Z-40. F0.25\nG80\nX52.", options), ["", "cycle", "", "cycle"], "G80 ends drilling cycles only");
});

test("in one block, the last of a turning cycle and a motion code counts", () => {
	const options = presetOptions("fanuc-lathe-a");
	assert.deepEqual(outcomes("G0 X62. Z2.\nG18 G90 G54 G0 X40. Z3.\nX38.", options), ["", "G0 X40 Z3", "G0 X38 Z3"], "a header written for G-code system B still draws its rapid");
	assert.deepEqual(outcomes("G0 X62. Z2.\nG0 G90 X56. Z-40. F0.25\nX52.\nG0 X70.", options), ["", "cycle", "cycle", "G0 X70 Z2"]);
	assert.deepEqual(outcomes("G0 X62. Z2.\nG90 G40\nG0 X50.", options), ["", "", "G0 X50 Z2"], "without a position it only turns the cycle on");
});

test("the bottom bar shows a lathe cycle while it is on", () => {
	const options = presetOptions("fanuc-lathe-a");
	const bar = blocks => {
		const document = makeDocument(blocks.join("\n"));
		return motion.getModalStateAtLine(document, blocks.length - 1, options).modalGroups.filter(group => ["motion", "cycle"].includes(group.key)).map(group => `${group.code} ${group.shortLabel}`);
	};
	assert.deepEqual(bar(["G0 X62. Z2.", "G90 X56. Z-40. F0.25", "X52."]), ["G90 Turning cycle"]);
	assert.deepEqual(bar(["G90 X56. Z-40. F0.25", "G0 X70."]), ["G00 Rapid"]);
	assert.deepEqual(bar(["G0 X0 Z5.", "G83 Z-20. F0.1"]), ["G83 Face drilling - FANUC"], "in place of the motion code, as on a mill");
	assert.deepEqual(bar(["G0 X0 Z5.", "G83 Z-20. F0.1", "G80"]), ["G00 Rapid"]);
});

test("the built-in lathe tables keep G90 absolute and leave G92 and G94 alone", () => {
	const table = dialect.getGCodeDialectProfile("fanucIso").bindings.lathe;
	assert.equal(table["distance.absolute"].code, 90);
	for (const id of ["turning", "threading", "facing"]) assert.equal(table[`cycle.lathe.fanuc.${id}`], null, id);
	assert.equal(table["cycle.lathe.fanuc.faceDrilling"].code, 83);
	assert.deepEqual(outcomes("G0 X62. Z2.\nG90 X56. Z-40.\nX52.", { ...lathe, workOffsets: {} }), ["", "G0 X56 Z-40", "G0 X52 Z-40"]);
	const haas = dialect.getGCodeDialectProfile(presetOptions("haas-ngc-lathe").gCodeDialectId).bindings.lathe;
	assert.equal(haas["cycle.lathe.haas.dwellBoring"].code, 89, "a Haas lathe's G89 bores along Z");
	assert.equal(haas["cycle.lathe.fanuc.sideBoring"], null);
	assert.equal(haas["cycle.lathe.fanuc.sideDrilling"], null);
});

// ---- What the makers' manuals say --------------------------------------------
test("G28 without an axis sends every axis home on a Haas mill, and moves nothing elsewhere", () => {
	const source = "G21 G90 G94\nG0 X10. Y20. Z30.\nG28\nG53 G0 X-5. Y0. Z0.";
	const offsets = { workOffsets: { G54: { x: -100, y: -50, z: -200 } } };
	const rows = id => motion.analyzeChronobladeRange(makeDocument(source), undefined, { ...(id ? millPreset(id) : mill), ...offsets, rapidRate: 6000 }).rows.filter(row => row.type === "motion");
	const [home, after] = rows("haas-ngc-mill");
	assert.equal(home.instruction, "G28 to machine zero");
	assert.equal(home.distance, Math.hypot(90, 30, 170), "straight there, from G54 X10 Y20 Z30");
	assert.equal(after.distance, 5);
	assert.deepEqual(rows().map(row => row.lineNumber), [4], "FANUC");
	assert.deepEqual(motion.analyzeVisionRange(makeDocument("G21 G90\nG0 X10. Y20. Z30.\nG28 Z#9"), undefined, millPreset("haas-ngc-mill")).rows.length, 0, "an axis whose value isn't known isn't a bare G28");
});

test("G107, G112 and G113 are G7.1, G12.1 and G13.1 on a lathe", () => {
	const source = on => `G98 G18\nG0 X40. Z5. C0.\n${on ? "G12.1" : "G112"}\nG1 X20. C10. F100.\nC-10.\n${on ? "G13.1" : "G113"}\nG0 X50.\n${on ? "G7.1" : "G107"} C20.\nG1 Z-10. C90.\n${on ? "G7.1" : "G107"} C0.\nG0 X60.`;
	const read = on => vision(source(on), lathe).map(row => ({ ...row, code: undefined, sourceLine: undefined }));
	const plain = rows => JSON.stringify(rows.map(row => [row.lineNumber, row.instruction, row.start, row.end, row.timeSeconds, row.points]));
	assert.ok(read(true).length > 4);
	assert.equal(plain(read(false)), plain(read(true)));
	const [match] = dialect.resolveGCodeOperations([{ letter: "G", value: 112, raw: "112" }], lathe);
	assert.equal(match.operation, dialect.G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE);
	assert.deepEqual(dialect.resolveGCodeOperations([{ letter: "G", value: 112, raw: "112" }], { ...lathe, machineMode: "mill" }), [], "a mill's table has none of them");
});

test("G97 without S keeps the speed the surface speed had reached", () => {
	const report = source => motion.analyzeChronobladeRange(makeDocument(`G21 G18 G99\n${source}`), undefined, { ...lathe, cssSurfaceSpeedUnit: "mPerMin" }).rows.filter(row => row.type === "motion").at(-1);
	const css = "G97 S500 M3\nG50 S3000\nG96 S200\nG0 X50. Z2.\n";
	const rpm = 200000 / (Math.PI * 50);
	assert.ok(Math.abs(report(`${css}G97\nG1 Z-10. F0.2`).timeSeconds - 12 / (0.2 * rpm) * 60) < 1e-6);
	assert.ok(Math.abs(report(`${css}G97 S800\nG1 Z-10. F0.2`).timeSeconds - 12 / (0.2 * 800) * 60) < 1e-6);
	assert.ok(Math.abs(report(`${css}G0 X10.\nG97\nG1 Z-10. F0.2`).timeSeconds - 12 / (0.2 * 3000) * 60) < 1e-6, "at the G50 limit");
	assert.ok(Math.abs(report("G97 S500 M3\nG0 X50. Z2.\nG97\nG1 Z-10. F0.2").timeSeconds - 12 / (0.2 * 500) * 60) < 1e-6, "no surface speed before it");
});
