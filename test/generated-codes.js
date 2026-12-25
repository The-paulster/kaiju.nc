// Random programs from every G and M code KAIJU knows, on every built-in machine. Each code is
// dealt like a card, so all of them turn up, each time beside others. What the programs draw
// isn't known in advance: generated-codes.test.js checks what has to be true of any program.
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
const machine = require("../src/MetaMachineMode");
const { getMachinePresets } = require("../src/MetaMachinePresets");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");
const { getCycleCodexPage } = require("../src/kaijuCodex");
const { makeRandom } = require("./generated-programs");
require("../src/MetaCycleMacro");

const round = value => Number(value.toFixed(3));
const AXES = [{ letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 7200 }, { letter: "B", carries: "table", axis: [0, 1, 0], pivot: [5, 0, -30], positive: "rightHanded", rapidRate: 3600 }];

function getTable(profile) {
	const compiled = dialect.compileMachineCodes(profile.gCodeDialectId, profile.bindings, profile.label);
	const table = compiled ? compiled.profile : dialect.getGCodeDialectProfile(profile.gCodeDialectId);
	return Object.entries(table.bindings[profile.machineMode === "mill" ? "mill" : "lathe"]).filter(([, binding]) => binding);
}

// Every built-in machine, a mill with rotary axes and dogleg rapids, and one of each kind
// for the cycles that no built-in machine has.
function getMachines() {
	const machines = getMachinePresets().map(({ preset }) => machine.makeMachineFromPreset(preset.id).machine);
	const [mill, lathe] = ["fanuc-mill", "fanuc-lathe-a"].map(id => machine.makeMachineFromPreset(id).machine);
	machines.push({ ...mill, id: "five-axis", label: "Five axes", rotaryAxes: AXES, rapidPath: "independent", rapidRates: { x: 9000, y: 6000, z: 4000 }, scalingSteps: "thousandth" });
	const bound = new Set(machine.normalizeMachineProfiles(machines).flatMap(getTable).map(([operation]) => operation));
	for (const base of [mill, lathe]) {
		const mode = base.machineMode === "mill" ? "mill" : "lathe", bindings = {};
		const left = [...CANNED_CYCLES.filter(entry => entry.mode === mode).map(entry => entry.id), ...(mode === "mill" ? ["compensation.leftDynamic", "compensation.rightDynamic"] : ["liveTool.clockwise", "liveTool.counterclockwise", "liveTool.stop"])].filter(id => !bound.has(id));
		left.forEach((id, index) => { bindings[id] = { letter: dialect.G_CODE_OPERATION_DEFINITIONS[id]?.wordLetter || "G", code: 200 + index }; });
		machines.push({ ...base, id: `owner-${mode}`, label: `Owner's ${mode}`, bindings: { ...base.bindings, [mode]: { ...base.bindings?.[mode], ...bindings } } });
	}
	return machine.normalizeMachineProfiles(machines);
}

// The example of a cycle's manual page, with the machine's own code for it.
const examples = new Map();
function getExample(entry) {
	if (!examples.has(entry.id)) {
		const text = fs.readFileSync(path.join(__dirname, "..", "codex", getCycleCodexPage(entry.id)), "utf8").replace(/\r\n/g, "\n");
		examples.set(entry.id, (text.match(/```gcode\n([\s\S]*?)```/) || [])[1]?.trimEnd().split("\n") || []);
	}
	return examples.get(entry.id);
}

function makeCodeProgram(profile, seed, cards, length = 22) {
	const random = makeRandom(seed), isMill = profile.machineMode === "mill", isDiameter = profile.machineMode === "latheDiameter";
	const lines = [isMill ? "G21 G17 G90 G94 G40 G49 G80" : "G21 G18 G99 G40", "G54", "T0101", `G97 S${random.int(300, 3000)} M3`, `G0 X${isMill ? "10. Y5. Z30." : "80. Y0. Z5."} F${isMill ? "200." : "0.2"}`], used = [];
	const number = (low = -40, high = 40) => { const value = round(random.between(low, high)); return Number.isInteger(value) ? `${value}.` : String(value); };
	const positive = (low = 1, high = 90) => number(low, high);
	const some = list => { const taken = list.filter(() => random.chance(0.5)); return (taken.length ? taken : [random.pick(list)]).join(" "); };
	const place = () => isMill ? some([`X${number()}`, `Y${number()}`, `Z${number(-20, 40)}`]) : some([`X${positive(1, isDiameter ? 90 : 45)}`, `Z${number(-60, 5)}`, ...(random.chance(0.2) ? [`U${number(-4, 4)}`] : []), ...(random.chance(0.15) ? [`C${number(-180, 180)}`] : [])]);
	const arc = () => random.chance(0.4) ? `${place()} R${positive(20, 90)}` : isMill ? `I${number(-15, 15)} J${number(-15, 15)}` : `${place()} I${number(-9, 9)} K${number(-9, 9)}`;
	// The words that belong to a code, by what it does.
	const WORDS = [
		[/^motion\.arc/, arc], [/^motion\.(rapid|linear|skip)|^coordinate\.machine$/, () => `${place()}${random.chance(0.4) ? ` F${isMill ? positive(50, 900) : positive(0.05, 0.5)}` : ""}`],
		[/^motion\.threading/, () => `Z${number(-30, 0)} F${positive(0.5, 3)}`], [/^motion\.(reference|return)/, () => isMill ? some(["X0.", "Y0.", "Z0."]) : some(["U0.", "W0."])],
		[/^motion\.dwell/, () => random.pick(["P500", "X1.5", "P1000"])], [/^motion\.polar|^motion\.cylind/, () => random.pick(["", `C${positive(5, 40)}`])],
		[/^feed\./, () => random.chance(0.6) ? `F${isMill ? positive(50, 900) : positive(0.05, 0.5)}` : ""],
		[/^spindle\.(constant|fixed|rpm)/, () => `S${random.int(100, 2500)}`], [/^coordinate\.(localShift|positionSet)/, place],
		[/^coordinate\.setting/, () => random.pick([`L2 P${random.int(1, 6)} ${place()}`, `L10 P1 R${positive(20, 150)}`, `L20 P1 ${place()}`])], [/^coordinate\.extended/, () => `P${random.int(1, 6)}`],
		[/rotationOn$/, () => `X${number()} Y${number()} R${number(-180, 180)}`], [/scalingOn$/, () => `X${number()} Y${number()} Z0. ${random.pick(["P1.5", "P2000", "I2. J2. K1.", "I-1. J1. K1.", ""])}`], [/mirrorO/, () => random.pick(["X0.", "Y5.", "X0. Y0."])],
		[/tiltedPlane(On|Compose)$/, () => random.pick([`X${number()} Y${number()} Z${number()} I${number(-60, 60)} J${number(-60, 60)} K${number(-60, 60)}`, `P1 Q321 X0. Y0. Z0. I${number(-60, 60)} J${number(-60, 60)} K0.`, `P4 X0. Y0. Z5. I${number(-40, 40)} J${number(-40, 40)} K0.`])],
		[/^toolLength\.(?!off)/, () => "H1"], [/^compensation\.(?!off)/, () => "D1"], [/subprogramCall/, () => random.pick(["P9000", "P9000 L2"])], [/(macroCall|MacroCall)$/, () => "P9000 A1.5 B2."]
	];
	const examplesBy = new Map(CANNED_CYCLES.map(entry => [entry.id, entry]));
	const code = binding => `${dialect.formatGCodeBinding(binding)}${(binding.requiredWords || []).map(word => ` ${word}${random.int(100, 2500)}`).join("")}`;
	for (let index = 0; index < length; index++) {
		const [operation, binding] = cards.next();
		used.push(operation);
		const cycle = examplesBy.get(operation);
		if (cycle && random.chance(0.7)) {
			// Its own example, whole. The program's end isn't part of it.
			const own = getExample(cycle).filter(line => !/\bM(30|2|02)\b|^%|^O\d/.test(line));
			const from = new RegExp(`\\bG0*${String(cycle.commonCode).replace(".", "\\.")}(?![\\d.])`, "g");
			lines.push(...own.map(line => line.replace(from, dialect.formatGCodeBinding(binding))));
		} else if (cycle) lines.push(`${code(binding)} ${place()} ${isMill ? `Z-${positive(2, 20)} R${positive(1, 5)} Q2.5 F${positive(50, 300)}` : `Z-${positive(2, 20)} F0.2`}`);
		else lines.push(`${code(binding)} ${WORDS.find(([pattern]) => pattern.test(operation))?.[1]() ?? ""}`.trim());
		// A move or two after it, under whatever it turned on.
		if (random.chance(0.6)) lines.push(random.pick([`G1 ${place()} F${isMill ? positive(50, 900) : positive(0.05, 0.5)}`, `G0 ${place()}`, place(), `G${random.pick([2, 3])} ${arc()}`]));
		if (isMill && random.chance(0.12)) lines.push(`G0 ${some([`B${number(-90, 90)}`, `C${number(-180, 180)}`])}`);
	}
	lines.push("M30", "O9000", `G91 G1 ${isMill ? "X1." : "W-1."} F100.`, "G90", "M99");
	return { seed, machine: profile.label, text: lines.join("\n"), used };
}

// Deals a machine's codes in a new order each time round.
function dealCards(table, seed) {
	const random = makeRandom(seed);
	let deck = [];
	return { next() {
		if (!deck.length) deck = table.map(card => [random.next(), card]).sort((a, b) => a[0] - b[0]).map(([, card]) => card);
		return deck.pop();
	} };
}

// ---- What has to be true of any program -------------------------------------------
const NEAR = 1e-3;
const listOf = point => [point.x, point.y, point.z].map(value => value ?? 0);
const gap = (a, b) => Math.hypot(...listOf(a).map((value, index) => value - listOf(b)[index]));
const show = point => `(${listOf(point).map(value => value.toFixed(3)).join(", ")})`;
const isDrawn = row => row.type === "motion" && row.points?.length > 0;

function findProblems(text, seed) {
	const problems = [], document = makeDocument(text, { uri: `codes-${seed}.nc` });
	const visionOptions = getVisionOptions(document), chronobladeOptions = getChronobladeOptions(document);
	const vision = motion.analyzeVisionRange(document, undefined, visionOptions).rows;
	const times = motion.analyzeChronobladeRange(document, undefined, chronobladeOptions).rows;

	// What is drawn is made of numbers, and each move starts where the last one ended.
	for (const row of vision.filter(isDrawn)) if (!row.points.every(point => listOf(point).every(Number.isFinite))) problems.push(`line ${row.lineNumber} (${row.instruction}) draws a point that isn't a number`);

	// Vision and Chronoblade take the same time for each line.
	const add = rows => { const sums = new Map(); for (const row of rows) if (row.type === "motion" && Number.isFinite(row.timeSeconds)) sums.set(row.lineNumber, (sums.get(row.lineNumber) || 0) + row.timeSeconds); return sums; };
	const [drawn, timed] = [vision, times].map(add);
	// Vision knows where the tool starts, and Chronoblade doesn't.
	drawn.delete(vision.find(isDrawn)?.lineNumber);
	for (const [line, seconds] of drawn) if (Math.abs((timed.get(line) || 0) - seconds) > 1e-6 * Math.max(1, seconds)) problems.push(`line ${line} takes ${seconds.toFixed(4)} s in Vision and ${(timed.get(line) || 0).toFixed(4)} s in Chronoblade`);

	// Formatting twice changes nothing more, and the path stays.
	const formatting = getFormattingOptions(document, {}), once = formatDocumentText(text, formatting);
	if (formatDocumentText(once, formatting) !== once) problems.push("formatting it twice changes it again");
	const path = rows => rows.filter(isDrawn).map(row => ({ line: row.lineNumber, end: row.points.at(-1), row }));
	const compare = (name, own, other) => {
		const at = own.findIndex((item, index) => !other[index] || other[index].line !== item.line || gap(item.end, other[index].end) > NEAR);
		if (at >= 0) problems.push(`${name}: line ${own[at].line} (${own[at].row.instruction}) ends at ${show(own[at].end)}, ${other[at] ? `and then line ${other[at].line} (${other[at].row.instruction}) at ${show(other[at].end)}` : "and then nowhere"}`);
		else if (own.length !== other.length) problems.push(`${name}: ${other.length} moves instead of ${own.length}`);
	};
	compare("read again", path(vision), path(motion.analyzeVisionRange(document, undefined, visionOptions).rows));
	compare("formatted", path(vision), path(motion.analyzeVisionRange(makeDocument(once, { uri: `codes-${seed}.nc` }), undefined, visionOptions).rows));

	updateDiagnostics(document, { set() {}, delete() {} });
	for (let line = 0; line < document.lineCount; line += 3) motion.getModalStateAtLine(document, line, visionOptions);
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
	const traced = motion.analyzeVisionRange(document, undefined, { ...visionOptions, executionTrace }).rows;
	for (const row of traced.filter(isDrawn)) if (!row.points.every(point => listOf(point).every(Number.isFinite))) problems.push(`line ${row.lineNumber} (${row.instruction}) draws a point that isn't a number when run`);
	return problems;
}

module.exports = { getMachines, getTable, makeCodeProgram, dealCards, findProblems };
