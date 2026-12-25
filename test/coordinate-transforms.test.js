// Rotation, scaling, mirror image, polar coordinates, tilted planes and turning tables and
// heads: a small case for each thing that has gone wrong before. generated-programs.test.js
// has them all in combination.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument, configurationValues } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const machine = require("../src/MetaMachineMode");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");
const { compileMachineCodes } = require("../src/MetaGCodeDialect");
const { getMachinePresets } = require("../src/MetaMachinePresets");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getCycleCodexPage } = require("../src/kaijuCodex");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
require("../src/MetaCycleMacro");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", rapidRate: 6000, gCodeDialectId: "fanucIso" };
const TABLE = { ...MILL, rotaryAxes: [{ letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 7200 }, { letter: "A", carries: "table", axis: [1, 0, 0], pivot: [0, 0, 0], positive: "rightHanded", min: -30, max: 120, rapidRate: 3600 }] };
const HEAD = { ...MILL, rotaryAxes: [{ letter: "B", carries: "head", axis: [0, 1, 0], pivot: [0, 0, 100], positive: "rightHanded", rapidRate: 3600 }, { letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 7200 }] };

const rowsOf = (source, options = MILL) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows.filter(row => row.type === "motion" && row.points?.length);
const list = ({ x = 0, y = 0, z = 0 }) => [x, y, z];
const lineOf = (source, line, options) => rowsOf(source, options).filter(row => row.lineNumber === line);
const endOf = (source, line, options) => list(lineOf(source, line, options).at(-1).points.at(-1));
const notesOf = (source, options = MILL) => motion.analyzeVisionRange(makeDocument(source), undefined, options).rows.flatMap(row => row.warnings || []).join("\n");
const near = (actual, expected, message, limit = 1e-3) => assert.ok(actual.every((value, index) => Math.abs(value - expected[index]) < limit), `${message || ""} ${actual} isn't ${expected}`);

test("G51 takes its scale in the machine's steps, and a decimal point is the factor itself", () => {
	const at = (words, unit) => endOf(`G90 G0 X0. Y0. Z0.\nG51 X0. Y0. Z0. ${words}\nG1 X10. Y10. F100.`, 3, { ...MILL, ...(unit ? { scaling: { unit } } : {}) });
	near(at("P200000", "hundredThousandth"), [20, 20, 0]);
	near(at("P2000", "thousandth"), [20, 20, 0]);
	near(at("P2", "factor"), [20, 20, 0]);
	for (const unit of [undefined, "hundredThousandth", "thousandth", "factor"]) near(at("P2.5", unit), [25, 25, 0], unit);
	near(at("I2. J-1.5 K1.", "thousandth"), [20, -15, 0], "one for each axis, without a P");
	// A variable has no decimal point to show: the steps count only where they give a real scale.
	near(at("P#100", "thousandth").map((_, index) => endOf("G90 G0 X0. Y0. Z0.\n#100=2.\nG51 X0. Y0. Z0. P#100\nG1 X10. Y10. F100.", 4, { ...MILL, scaling: { unit: "thousandth" } })[index]), [20, 20, 0]);
	near(endOf("G90 G0 X0. Y0. Z0.\n#100=1500\nG51 X0. Y0. Z0. P#100\nG1 X10. Y10. F100.", 4, { ...MILL, scaling: { unit: "thousandth" } }), [15, 15, 0]);
});

test("G51 says what it had to assume, and what it can't apply", () => {
	const scaled = (words, options) => notesOf(`G90 G0 X0. Y0. Z0.\nG51 X0. Y0. Z0. ${words}\nM8\nG1 X10. F100.`, options);
	assert.match(scaled("P200000"), /steps of 0\.00001/, "nobody has set the steps, and the note outlives the M8");
	assert.doesNotMatch(scaled("P200000", { ...MILL, scaling: { unit: "hundredThousandth" } }), /steps/);
	assert.doesNotMatch(scaled("P2."), /steps/);
	assert.match(scaled(""), /magnification set on the control/);
	near(endOf("G90 G0 X0. Y0. Z0.\nG51 X0. Y0. Z0.\nG1 X10. F100.", 3), [10, 0, 0], "and is then left out");
	assert.match(scaled("P#5"), /couldn't be worked out/);
});

test("the holes of a repeated G16 cycle go around the circle", () => {
	const source = "G90 G17 G0 X0. Y0. Z10.\nG16\nG99 G81 X20. Y0. Z-5. R2. F100.\nG91 Y90. K3\nG80 G15";
	const bottoms = lineOf(source, 4).filter(row => row.points.at(-1).z < -4.9).map(row => list(row.points.at(-1)));
	assert.equal(bottoms.length, 3);
	[[0, 20, -5], [-20, 0, -5], [0, -20, -5]].forEach((hole, index) => near(bottoms[index], hole));
});

test("a second G68 takes the place of the first, and in G91 adds to it", () => {
	const start = "G90 G0 X0. Y0.\nG68 X0. Y0. R90.\n";
	near(endOf(`${start}G68 X0. Y0. R180.\nG0 X10. Y0.`, 4), [-10, 0, 0]);
	near(endOf(`${start}G91 G68 X0. Y0. R45.\nG90 G0 X10. Y0.`, 4), [10 * Math.cos(Math.PI * 0.75), 10 * Math.sin(Math.PI * 0.75), 0]);
	assert.match(notesOf(`${start}G91 G68 X0. Y0. R45.\nG90 G0 X10. Y0.`), /now 135 degrees/);
});

test("one axis after G53, G55 or G28 under a rotation starts from where the tool is", () => {
	const options = { ...MILL, workOffsets: { G54: { x: 100, y: 0, z: 0 }, G55: { x: 0, y: 50, z: 0 } } };
	const start = "G90 G54 G0 X0. Y0. Z0.\nG68 X0. Y0. R90.\nG0 X10. Y20.\n";
	near(endOf(`${start}G53 G0 X60. Y40.\nG0 X30.`, 5, options), [60, 30, 0], "Y of the program is -X of the machine, and stays");
	near(endOf(`${start}G55\nG0 X30.`, 5, options), [80, 80, 0]);
});

test("a full circle turns and mirrors with everything else", () => {
	const furthest = (on, axis) => Math.max(...lineOf(`G90 G17 G0 X0. Y0. Z0.\n${on}\nG0 X0. Y0.\nG2 I10. F100.`, 4)[0].points.map(point => point[axis]));
	assert.ok(Math.abs(furthest("G68 X0. Y0. R90.", "y") - 20) < 0.05, "its centre is up instead of right");
	assert.ok(Math.abs(furthest("G51.1 X0.", "x")) < 0.05, "its centre is left instead of right");
	// Mirrored, G2 runs the other way round.
	const second = lineOf("G90 G17 G0 X0. Y0. Z0.\nG51.1 X0.\nG0 X0. Y0.\nG2 I10. F100.", 4)[0].points[10];
	assert.ok(second.y > 0, "up first, like the mirror image of a G2 from its left");
});

test("arcs after a mirror ends turn the way they are written", () => {
	const source = "G90 G17 G0 X0. Y0. Z0.\nG51.1 X0.\nG2 X10. Y10. R10. F100.\nG50.1 X0.\nG0 X0. Y0.\nG2 X10. Y10. I10. J0.\nX20. Y0. I0. J-10.";
	for (const line of [6, 7]) assert.equal(lineOf(source, line)[0].motionCode, 2);
	const middle = lineOf(source, 6)[0].points;
	near(list(middle[middle.length >> 1]), [10 - 10 * Math.SQRT1_2, 10 * Math.SQRT1_2, 0], "", 0.05);
	// The G2 that is still on is a G2 again, without being written again.
	const [still] = lineOf("G90 G17 G0 X0. Y0. Z0.\nG51.1 X0.\nG2 X10. Y10. R10. F100.\nG50.1 X0.\nX0. Y20. I10. J0.", 5);
	assert.equal(still.motionCode, 2);
	assert.ok(still.points.every(({ x, y }) => Math.abs(Math.hypot(x, y - 10) - 10) < 1e-6) && still.points[5].y > 10);
});

test("G52 under a rotation shifts the frame, and G28's point isn't rotated: both say so", () => {
	assert.match(notesOf("G90 G0 X0. Y0.\nG68 X0. Y0. R90.\nG52 X10. Y0.\nG0 X0. Y0."), /while a coordinate transform is on/);
	assert.match(notesOf("G90 G0 X0. Y0.\nG68 X0. Y0. R90.\nG28 X10."), /point of this reference return as it's written/);
	assert.doesNotMatch(notesOf("G90 G0 X0. Y0.\nG68 X0. Y0. R90.\nG91 G28 Z0."), /reference return/, "the usual way home needs no note");
});

test("words that run more than once are transformed once each time", () => {
	const loop = "G90 G17 G0 X0. Y0. Z0.\nG68 X0. Y0. R90.\n#1=0\nWHILE[#1LT4]DO1\nG0 X10. Y0.\nG2 X20. Y10. I10. J0. F100.\nG1 X[20.+#1] Y0.\n#1=#1+1\nEND1\nM30";
	const document = makeDocument(loop), check = motion.createMotionCheck(document, MILL, { arcs: true });
	buildExecutionTrace(document, { visitLine: check.visitLine });
	assert.deepEqual([...check.finish().arcs].filter(([, { valid }]) => valid === false), [], "Alert, which reads each line's words once");
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
	const ends = rowsOf(loop, { ...MILL, executionTrace }).filter(row => row.lineNumber === 7).map(row => list(row.points.at(-1)));
	assert.equal(ends.length, 4);
	ends.forEach((end, index) => near(end, [0, 20 + index, 0]));
});

// ---- Every mill cycle, turned, mirrored and scaled -----------------------------

const sin30 = 0.5, cos30 = Math.sqrt(3) / 2;
const PLACES = {
	"G68 X10. Y-5. R30.": ([x, y, z]) => [10 + (x - 10) * cos30 - (y + 5) * sin30, -5 + (x - 10) * sin30 + (y + 5) * cos30, z],
	"G51.1 X4.": ([x, y, z]) => [8 - x, y, z], "G51.1 X4. Y-3.": ([x, y, z]) => [8 - x, -6 - y, z], "G51 X0. Y0. Z0. P2.": ([x, y, z]) => [2 * x, 2 * y, 2 * z]
};

function optionsFor(entry) {
	if (entry.shared !== false) return MILL;
	const presets = getMachinePresets().filter(({ machine: { bindings } }) => bindings?.mill?.[entry.id]);
	const { machine: own } = presets.find(({ machine: { bindings } }) => bindings.mill[entry.id].code === entry.commonCode) || presets[0] || { machine: { gCodeDialectId: "fanucIso", bindings: { mill: { [entry.id]: { code: entry.commonCode } } }, label: entry.label } };
	return { ...MILL, gCodeDialectId: compileMachineCodes(own.gCodeDialectId, own.bindings, own.label).profile.id };
}

for (const entry of CANNED_CYCLES.filter(({ mode, support }) => mode === "mill" && support.startsWith("Simulated (G17"))) {
	test(`${entry.label} (G${entry.commonCode}) goes where a rotation, a mirror image or a scale puts it`, () => {
		const page = fs.readFileSync(path.join(__dirname, "..", "codex", getCycleCodexPage(entry.id)), "utf8").replace(/\r\n/g, "\n");
		const example = page.match(/```gcode\n([\s\S]*?)```/)[1], options = optionsFor(entry);
		const draw = on => rowsOf(`G90 G17 G21 G94\nG0 X0. Y0. Z100.\n${on}\nG0 X1. Y1. Z90.\n${example}`, options).filter(row => row.lineNumber > 4);
		const plain = draw("");
		assert.ok(plain.length > 1);
		for (const [on, place] of Object.entries(PLACES)) {
			const isScaled = on.startsWith("G51 "), moved = draw(on);
			// A scale leaves the depth of a peck as it is, so a deeper hole takes more of them.
			const isPecked = isScaled && moved.length !== plain.length && /\b[QIJK]/.test(example);
			if (isPecked) {
				near(list(moved.at(-1).points.at(-1)), place(list(plain.at(-1).points.at(-1))), on);
				continue;
			}
			assert.equal(moved.length, plain.length, on);
			for (const [index, row] of plain.entries()) for (const pick of [points => points[0], points => points[points.length >> 1], points => points.at(-1)]) {
				const [seen, wanted] = [list(pick(moved[index].points)), place(list(pick(row.points)))];
				near(isScaled ? seen.slice(0, 2) : seen, wanted, `${on}, line ${row.lineNumber - 4}:`);
			}
		}
	});
}

// ---- Tilted planes, tables and heads ---------------------------------------------

test("G53.1 turns the machine and reads the tool's position again", () => {
	const source = "G90 G0 X0. Y0. Z50. A0. C0.\nG68.2 X0. Y0. Z0. I0. J30. K0.\nG53.1\nG0 X0.\nG69\nG0 X5.";
	const turn = lineOf(source, 3, TABLE)[0];
	assert.ok(turn, "the turn is drawn");
	// The table's A turns the part to -30 degrees at most, and the tool then points along the plane's Z.
	near(turn.toolAxis, [0, -Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]);
	near(list(turn.points[0]), [0, 0, 50]);
	near(list(turn.points.at(-1)), [0, -25, 50 * cos30], "the slides stay, so the tip goes around the part");
	near(endOf(source, 4, TABLE), [0, -25, 50 * cos30], "an axis that isn't named stays where it is");
});

test("G53.1 says when it can't be worked out, and why", () => {
	const tilted = (angles, options) => notesOf(`G90 G0 X0. Y0. Z50.\nG68.2 X0. Y0. Z0. ${angles}\nG53.1\nG0 X0. Y0. Z10.`, options);
	assert.match(tilted("I0. J30. K0."), /doesn't know this machine's rotary axes/);
	assert.match(tilted("I0. J30. K0.", { ...TABLE, rotaryAxes: TABLE.rotaryAxes.slice(1) }), /two rotary axes/);
	assert.match(tilted("I0. J60. K0.", { ...TABLE, rotaryAxes: [{ ...TABLE.rotaryAxes[0], min: -10, max: 10 }, TABLE.rotaryAxes[1]] }), /beyond the travel/);
	assert.match(notesOf("G90 G0 X0. Y0. Z50.\nG53.1\nG0 X0. Y0. Z10.", TABLE), /requires an active tilted working plane/);
});

test("two answers as near as each other: KAIJU takes one and names the other", () => {
	const wide = { ...TABLE, rotaryAxes: TABLE.rotaryAxes.map(axis => ({ ...axis, min: undefined, max: undefined })) };
	const notes = notesOf("G90 G0 X0. Y0. Z50.\nG68.2 X0. Y0. Z0. I90. J30. K0.\nG53.1\nG0 X0. Y0. Z10.", wide);
	assert.match(notes, /equally near/);
});

test("axes turned by their own words in a tilted plane leave the slides where they are", () => {
	const by = turn => rowsOf(`G90 G0 X0. Y0. Z50. A0. C0.\nG68.2 X0. Y0. Z0. I0. J30. K0.\n${turn}\nG0 X0.\nG0 Z0.`, TABLE).filter(row => row.lineNumber > 3).map(row => list(row.points.at(-1)));
	const [own, automatic] = [by("G0 A-30. C0."), by("G53.1")];
	assert.equal(own.length, automatic.length);
	own.forEach((end, index) => near(end, automatic[index]));
	near(own[0], [0, -25, 50 * cos30], "where the slides have it");
});

test("the tool goes around the part as a table turns, and a head swings the tip by the tool's length", () => {
	near(endOf("G90 G0 X10. Y0. Z0. A0. C0.\nG0 C90.", 2, TABLE), [0, -10, 0]);
	const [turn] = lineOf("G90 G0 X10. Y0. Z0. A0. C0.\nG0 C90.", 2, TABLE);
	assert.ok(turn.points.length > 40 && turn.points.every(({ x, y }) => y <= 0 && Math.abs(Math.hypot(x, y) - 10) < 1e-6), "a quarter circle");
	assert.deepEqual([turn.toolAxisPath.length, turn.rotary.to], [10, [0, 0, 90]], "playback gets the tool's direction on the way");
	// The tip is 50 below the end of the spindle, which is 100 below what the head turns about.
	near(endOf("G90 G0 X0. Y0. Z0. B0. C0.\nG10 L10 P1 R50.\nG43 H1\nG0 B90.", 4, HEAD), [-150, 0, 150]);
	assert.match(notesOf("G90 G0 X0. Y0. Z0. B0. C0.\nG0 B90.\nG1 X5. F100.", HEAD), /depends on the tool's length/);
});

test("G43.4 holds the tip on the part, and G49 leaves the slides", () => {
	const start = "G90 G0 X10. Y0. Z0. B0. C0.\nG10 L10 P1 R50.\nG43.4 H1\nG0 B30. C90.\n";
	assert.deepEqual(lineOf(start, 4, HEAD), [], "the tip doesn't move");
	near(endOf(`${start}G1 X20. F100.`, 5, HEAD), [20, 0, 0]);
	const after = lineOf(`${start}G49\nG0 X0. Y0. Z0.`, 6, HEAD)[0];
	near(list(after.points[0]), [10, 0, 0], "with the length of the tool that is still in");
	assert.match(notesOf(`${start}G49\nT2 M6\nG1 X5. F100.`, HEAD), /depends on the tool's length|aren't known/, "another tool has another length");
});

test("a G53 move and a turn under G43.4 don't mix up the angles", () => {
	const source = "G90 G0 X10. Y0. Z0. A0. C0.\nG43.4 H1\nG0 C90.\nG53 G0 Z30.\nG1 X10. Y0. Z0. C180. F100.";
	const [away, back] = [4, 5].map(line => lineOf(source, line, TABLE).at(-1).points);
	near(list(back[0]), list(away.at(-1)), "each move starts where the last one ended");
	near(list(back.at(-1)), [10, 0, 0]);
});

test("a reference return of only a rotary axis is drawn", () => {
	near(endOf("G90 G0 X0. Y10. Z0. A0. C0.\nG0 C90.\nG91 G28 X0. C0.", 3, TABLE), [0, 10, 0]);
});

test("a turn takes its time with the move: the slowest axis in G0, and all of them together in G1", () => {
	const seconds = (line, options = TABLE) => lineOf(`G90 G0 X0. Y0. Z0. A0. C0.\n${line}`, 2, options)[0].timeSeconds;
	assert.ok(Math.abs(seconds("G0 X10. C90.") - 90 / 7200 * 60) < 1e-9);
	assert.ok(Math.abs(seconds("G0 X10. A90.") - 90 / 3600 * 60) < 1e-9);
	assert.ok(Math.abs(seconds("G1 X10. C90. F100.") - Math.hypot(10, 90) / 100 * 60) < 1e-9);
	const rows = motion.analyzeChronobladeRange(makeDocument("G90 G0 X0. Y0. Z0. A0. C0.\nG1 X10. C90. F100."), undefined, TABLE).rows.filter(row => row.lineNumber === 2);
	assert.equal(rows.length, 1, "counted once");
});

// ---- Settings, formatting and Alert ----------------------------------------------

test("a machine's rotary axes and scaling steps are checked and reach the engine", () => {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const make = changes => machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", machineMode: "mill", ...changes }])[0];
	const axis = { letter: "C", carries: "table", axis: [0, 0, 1], pivot: [254, 0, 0], positive: "leftHanded" };
	assert.deepEqual([make({}).scalingSteps, make({}).rotaryAxes], ["unset", []]);
	for (const wrong of [{ scalingSteps: "often" }, { rotaryAxes: "C" }, { rotaryAxes: [{ ...axis, letter: "Q" }] }, { rotaryAxes: [axis, axis] }, { rotaryAxes: [{ ...axis, axis: [0, 0, 0] }] },
		{ rotaryAxes: [{ ...axis, pivot: ["x", 0, 0] }] }, { rotaryAxes: [{ ...axis, min: 10, max: -10 }] }, { rotaryAxes: [{ ...axis, rapidRate: -5 }] }, { rotaryAxes: [{ ...axis, carries: "both" }] }, { rapidPath: "curved" }]) {
		assert.throws(() => make(wrong), undefined, JSON.stringify(wrong));
	}
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [make({ scalingSteps: "factor", rotaryAxes: [axis], rapidPath: "independent", rapidRate: 10000 })]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	try {
		const options = source => machine.getMachineModeForDocument(makeDocument(source)).motionOptions;
		const metric = options("G21\nG0 X0."), inch = options("G20\nG0 X0.");
		assert.deepEqual([metric.scaling.unit, metric.rapidPath, metric.rotaryAxes[0].pivot], ["factor", "independent", [254, 0, 0]]);
		near(inch.rotaryAxes[0].pivot, [10, 0, 0], "an inch program's coordinates are in inches");
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
});

test("Haas reads P as the factor itself", () => {
	const { machine: haas } = machine.makeMachineFromPreset("haas-ngc-mill");
	assert.equal(machine.normalizeMachineProfiles([haas])[0].scalingSteps, "factor");
});

test("Format Document doesn't add a decimal point to a scale in steps", () => {
	const source = "G51 X10 Y0 I1500 J-500 K1000";
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const formatted = formatDocumentText(source, getFormattingOptions(makeDocument(source), { decimalPlaces: 3, addMissingDecimal: true }));
		assert.equal(formatted.trim(), "G51 X10.000 Y0.000 I1500 J-500 K1000");
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});

test("Alert notes a transform it can't be sure of, on its own code", () => {
	const find = source => {
		let found = [];
		updateDiagnostics(makeDocument(source), { set(uri, value) { found = value; }, delete() {} });
		return found.filter(item => item.code === "notSimulated").map(item => [item.range.start.line, source.split("\n")[item.range.start.line].slice(item.range.start.character, item.range.end.character), item.message]);
	};
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const [note] = find("G90 G0 X0. Y0. Z0.\nG51 X0. Y0. Z0. P2000\nG1 X10. F100.\nG50\nM30");
		assert.deepEqual(note.slice(0, 2), [1, "G51"]);
		assert.match(note[2], /steps of 0\.00001/);
		assert.deepEqual(find("G90 G0 X0. Y0. Z0.\nG68 X0. Y0. R45.\nG1 X10. F100.\nG69\nM30"), []);
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});
