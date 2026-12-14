// The Sense bar: every code follows the machine's bindings and says what the
// engine itself acts on.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { G_CODE_OPERATIONS: OPS, G_CODE_OPERATION_DEFINITIONS: DEFINITIONS } = dialect;

const MILL = { machineMode: "mill", xAxisMode: "radius", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 10000 };
const LATHE = { machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perRev", rapidRate: 10000 };
let documents = 0;
const program = lines => makeDocument([].concat(lines).join("\n"), { uri: `sense-bar-${documents++}.nc` });
const bar = (lines, options = MILL) => {
	const document = program(lines);
	return motion.getModalStateAtLine(document, document.lineCount - 1, options).modalGroups;
};
const codes = (lines, options) => bar(lines, options).map(entry => entry.code);
const entry = (key, lines, options) => bar(lines, options).find(item => item.key === key);
const bound = (mode, bindings) => ({ ...(mode === "mill" ? MILL : LATHE), gCodeDialectId: dialect.compileMachineCodes("fanucIso", { [mode]: bindings }, `Bar ${documents++}`).profile.id });

test("every bound code with a status group is on the bar, and its off code takes it off", () => {
	for (const options of [MILL, LATHE]) {
		const table = dialect.getGCodeDialectProfile("fanucIso").bindings[options === MILL ? "mill" : "lathe"];
		for (const [operation, binding] of Object.entries(table)) {
			const { statusGroup, statusOff } = DEFINITIONS[operation];
			if (!binding || !statusGroup) continue;
			const word = `${binding.letter}${binding.code}${binding.requiredWords.map(letter => ` ${letter}5`).join("")}`;
			const key = statusGroup === "cycle" ? "motion" : statusGroup;
			const found = entry(key, [word], options);
			if (statusOff) {
				assert.equal(found, undefined, word);
				const on = Object.entries(table).find(([other, candidate]) => candidate && DEFINITIONS[other].statusGroup === statusGroup && !DEFINITIONS[other].statusOff);
				if (on) assert.equal(entry(key, [`${on[1].letter}${on[1].code}`, word], options), undefined, word);
			} else {
				assert.equal(found.operation, operation, word);
				assert.equal(found.label, dialect.getOperationLabel(operation, options), word);
				assert.ok(found.label, word);
			}
		}
	}
});

test("the bar says what #4001 to #4014 say, line by line, in every example", () => {
	const GROUPS = { motion: 4001, plane: 4002, distanceMode: 4003, feedMode: 4005, units: 4006, cutterCompensation: 4007, toolLengthCompensation: 4008, cannedCycleReturn: 4010, coordinateSystem: 4014 };
	const examples = path.join(__dirname, "..", "examples");
	let compared = 0;
	for (const name of fs.readdirSync(examples).filter(file => file.endsWith(".nc"))) {
		const options = /^0[125]/.test(name) ? LATHE : MILL;
		const groups = options === MILL ? GROUPS : { ...GROUPS, plane: undefined, spindleSpeedMode: 4002 };
		const document = program(fs.readFileSync(path.join(examples, name), "utf8"));
		const reader = motion.createSystemMacroReader(options);
		for (let line = 0; line < Math.min(document.lineCount, 300); line++) {
			reader.advance(motion.maskCodeLine(document.lineAt(line).text, options), new Map(), new Map());
			for (const { key, code, operation } of motion.getModalStateAtLine(document, line, options).modalGroups) {
				if (!groups[key] || DEFINITIONS[operation].cycleId || DEFINITIONS[operation].extendedWorkOffset) continue;
				const value = reader.read(`#${groups[key]}`);
				if (value === undefined || value === null) continue;
				assert.equal(Number(code.slice(1)), value, `${name}, line ${line + 1}: ${code}, #${groups[key]}=${value}`);
				compared++;
			}
		}
	}
	assert.ok(compared > 500, `${compared} compared`);
});

test("rebound codes move on the bar, and the old codes mean nothing", () => {
	const options = bound("mill", {
		[OPS.UNITS_INCH]: { code: 70 }, [OPS.UNITS_METRIC]: { code: 71 }, [OPS.COMPENSATION_LEFT]: { code: 141 }, [OPS.COMPENSATION_OFF]: { code: 140 },
		[OPS.TOOL_LENGTH_PLUS]: { code: 143 }, [OPS.TOOL_LENGTH_OFF]: { code: 149 }, [OPS.SPINDLE_CLOCKWISE]: { code: 103, letter: "M" }, [OPS.COOLANT_FLOOD]: { code: 88, letter: "M" }, [OPS.PATH_EXACT_STOP]: null
	});
	assert.deepEqual(codes(["G70 G141 G143 M103", "M88"], options), ["G94", "G70", "G141", "G143", "M103", "G97", "M88"]);
	assert.deepEqual(codes(["G20 G41 G43 G61 M3 M8"], options), ["G94", "G97"]);
	// The engine acts on the same codes.
	const rows = motion.analyzeVisionRange(program(["G90 G0 X0. Y0. Z0.", "G1 G41 X1. F100.", "G1 G141 X2.", "G1 G140 X3."]), undefined, options).rows.filter(row => row.type === "motion");
	assert.deepEqual(rows.map(row => row.warnings.filter(warning => /compensation/.test(warning)).length), [0, 1, 0]);
	const reader = motion.createSystemMacroReader(options);
	for (const block of ["G70 G141 G143"]) reader.advance(block, new Map(), new Map());
	assert.deepEqual(["#4006", "#4007", "#4008"].map(macro => reader.read(macro)), [70, 141, 143]);
	reader.advance("G71 G140 G149", new Map(), new Map());
	assert.deepEqual(["#4006", "#4007", "#4008"].map(macro => reader.read(macro)), [71, 140, 149]);
	const markers = source => motion.analyzeVisionRange(program(["G0 X0. Y0. Z0.", source]), undefined, options).rows.filter(row => row.type === "event").map(row => row.markerKind);
	assert.deepEqual([markers("G141"), markers("G149"), markers("G43 H1")], [["compensation"], ["compensationCancel"], []]);
});

test("transforms and modal calls are on the bar only while they're on", () => {
	assert.deepEqual(codes(["G68 X0 Y0 R30.", "G51 X0 Y0 P2000", "G51.1 X0", "G16"]), ["G94", "G97", "G51", "G51.1", "G68", "G16"]);
	assert.deepEqual(codes(["G68 X0 Y0 R30.", "G51 X0 Y0 P2000", "G51.1 X0", "G16", "G69 G50", "G50.1 X0 G15"]), ["G94", "G97"]);
	assert.deepEqual(codes(["G66 P9000 A1."]), ["G94", "G97", "G66"]);
	assert.deepEqual(codes(["G66 P9000 A1.", "G67"]), ["G94", "G97"]);
	assert.deepEqual(codes(["G68", "G7", "G8"], LATHE), ["G99", "G97"], "not these on a lathe");
});

test("one work offset is on the bar at a time", () => {
	assert.deepEqual(["G54", "G54.1 P3", "G55", "G154 P5", "G59"].map((_, index, all) => entry("coordinateSystem", all.slice(0, index + 1)).code), ["G54", "G54.1 P3", "G55", "G154 P5", "G59"]);
});

test("a cycle is shown while it's active and the motion mode under it after G80", () => {
	const lines = ["G00 X0. Y0. Z5.", "G99 G81 X1. Z-5. R1. F100.", "X2.", "G80", "X10.", "G83 X1. Z-5. R1. Q1.", "G01 X20. F50.", "G80"];
	const shown = lines.map((_, index) => entry("motion", lines.slice(0, index + 1)).code);
	assert.deepEqual(shown, ["G00", "G81", "G81", "G00", "G00", "G83", "G01", "G01"]);
	assert.equal(entry("motion", ["G80"]), undefined);
	assert.equal(entry("motion", ["G00 X0.", "G31 Z-5. F100."]).code, "G00", "a skip move is its own block's");
});

// The bar is narrow: it shows each code's short name, and the tooltip the full one.
test("every name on the bar is short, and verbose text uses it", () => {
	for (const options of [MILL, LATHE]) {
		for (const [operation, { statusGroup }] of Object.entries(DEFINITIONS)) {
			if (!statusGroup || statusGroup === "cycle") continue;
			const short = dialect.getOperationShortLabel(operation, options);
			assert.ok(short && short.length <= 20, `${operation}: "${short}"`);
		}
	}
	const verbose = (lines, options) => motion.formatModalStateStatus({ modalGroups: bar(lines, options) }, true);
	assert.equal(verbose(["G99 G18 G40 M04", "G96 S200 G50 S600", "G54 M08"], LATHE),
		"G99 (Feed/rev) G18 (XZ plane) G40 (TNRC off) M04 (Spindle CCW) G96 (CSS) G50 S600 (Max RPM) G54 (WCS 1) M08 (Flood)");
	assert.equal(verbose(["G90 G17 G94 G41 D1 G43 H1 M03 S1000", "G55 M07"], MILL),
		"G90 (Absolute) G94 (Feed/min) G17 (XY plane) G41 (CRC left) G43 (TLC +) M03 (Spindle CW) G97 (Fixed RPM) G55 (WCS 2) M07 (Mist)");
	assert.equal(entry("coordinateSystem", ["G54"]).label, "Work coordinate system 1", "the tooltip keeps the full name");
});

test("tool length and path modes", () => {
	assert.deepEqual(["G43 H1", "G44 H1", "G43.1", "G43.4 H1", "G43.5 H1", "G49"].map(block => entry("toolLengthCompensation", [block]).code), ["G43", "G44", "G43.1", "G43.4", "G43.5", "G49"]);
	assert.deepEqual(["G61", "G62", "G63", "G64"].map(block => entry("pathControl", [block]).label), ["Exact stop mode", "Automatic corner override", "Tapping mode", "Cutting mode"]);
	assert.deepEqual(["G61", "G61.1", "G62"].map(block => entry("pathControl", [block]).shortLabel), ["Exact stop", "Hi-accuracy", "Corner override"]);
	assert.equal(entry("cutterCompensation", ["G41.1"]), undefined, "normal direction control on FANUC");
	assert.equal(entry("cutterCompensation", ["G41.1"], bound("mill", { [OPS.COMPENSATION_LEFT_DYNAMIC]: { code: 41.1 } })).code, "G41.1");
	assert.deepEqual([entry("cutterCompensation", ["G41"]).label, entry("cutterCompensation", ["G41"], LATHE).label], ["Cutter radius compensation left", "Tool nose radius compensation left"]);
	assert.deepEqual([entry("cutterCompensation", ["G41"]).shortLabel, entry("cutterCompensation", ["G41"], LATHE).shortLabel], ["CRC left", "TNRC left"]);
	assert.deepEqual([entry("cutterCompensation", ["G46"], LATHE).label, entry("cutterCompensation", ["G46"], LATHE).shortLabel], ["Automatic tool nose radius compensation", "Auto TNRC"]);
});
