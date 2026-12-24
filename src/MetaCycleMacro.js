// Role: run the macro of a canned cycle that is a card and a macro file. The macro runs in
// the shared execution pass (MetaExecutionTrace) as a small program of its own, and comes
// back as blocks with their words worked out. MetaMotionEngine turns those into moves on
// the cycle's own line. Cards belong to MetaCannedCycles.
const { buildExecutionTrace } = require("./MetaExecutionTrace");
const { maskCodeLine, parseWords } = require("./MetaMotionEngine");
const { buildMacroAliasMap } = require("./MetaMacroEngine");
const { G_CODE_OPERATIONS, getGCodeWordForOperation } = require("./MetaGCodeDialect");
const { setCycleMacroRunner, CYCLE_MACRO_EXTENSION } = require("./MetaCannedCycles/cards");
const { metaText } = require("./MetaText");

// Far more than any cycle needs, so only a macro that never ends gets here.
const MAX_MACRO_STEPS = 50000;
// Runs kept per macro. A program repeats a handful of cycles over many holes.
const MAX_KEPT_RUNS = 3000;
const PROGRAM_START = /^\s*(?:%|(?:N\d+\s*)?[O:]\s*\d+)/i;
// Text that can make the moves depend on where the hole is.
const USES_PLACE = /(?<![A-Z])[XYUVWABC](?![A-Z])|#\s*(?:5\d{3}|\[)/i;

// By entry: { lines, usesPlace, runs }. A changed file is a new entry.
const prepared = new WeakMap();

function prepare(entry) {
	let macro = prepared.get(entry);
	if (macro) return macro;
	const lines = entry.macro.split(/\r?\n/);
	// It runs as the main program, which ends at the next O number, so its own goes.
	const start = lines.findIndex(line => PROGRAM_START.test(line) && !/^\s*%/.test(line));
	const body = lines.map((line, index) => /^\s*%/.test(line) ? "" : index === start ? line.replace(PROGRAM_START, "") : line);
	macro = { body, usesPlace: body.some(line => USES_PLACE.test(maskCodeLine(line))), runs: new Map() };
	prepared.set(entry, macro);
	return macro;
}

// A plain decimal: 1e-7 would read as something else.
function formatWord(letter, value) {
	return `${letter}${value.toFixed(6)}`;
}

function makeMacroDocument(lines) {
	return {
		languageId: "gcode", version: 1, fileName: "cycle.nc",
		uri: { scheme: "kaiju-cycle", fsPath: "", path: "", toString: () => "kaiju-cycle:cycle.nc" },
		lineCount: lines.length,
		lineAt: line => ({ lineNumber: line, text: lines[line], isEmptyOrWhitespace: !lines[line].trim() }),
		getText: () => lines.join("\n")
	};
}

// { blocks: [{ words }] }, or { problem } when the macro can't be followed to its end.
// `values` are the macros it starts with; every other local macro is empty.
function runCycleMacro({ entry, values, position }, options = {}) {
	const macro = prepare(entry);
	const key = JSON.stringify([values, position.z, macro.usesPlace ? [position.x, position.y] : 0, options.gCodeDialectId, options.machineMode, options.emptyMacros, options.signedAngles, options.semicolonMode]);
	const kept = macro.runs.get(key);
	if (kept) return kept;
	const result = runOnce(entry, macro, values, position, options);
	if (macro.runs.size >= MAX_KEPT_RUNS) macro.runs.clear();
	macro.runs.set(key, result);
	return result;
}

function runOnce(entry, macro, values, position, options) {
	const word = operation => getGCodeWordForOperation(operation, options) || "";
	// Puts the tool where the cycle starts, so #5001-#5003 read right.
	const start = [word(G_CODE_OPERATIONS.DISTANCE_ABSOLUTE), word(G_CODE_OPERATIONS.MOTION_RAPID), formatWord("X", position.x), formatWord("Y", position.y), formatWord("Z", position.z)].join(" ");
	const document = makeMacroDocument([start, ...macro.body]);
	const macroAliases = buildMacroAliasMap(document);
	const blocks = [];
	let unknown;
	const visitLine = (lineNumber, codeLine, localChange, external, macroValues) => {
		if (lineNumber === 0 || !codeLine.trim()) return;
		const words = parseWords(codeLine, macroValues, macroAliases);
		if (!words.length) return;
		blocks.push({ words });
		const word = words.find(({ value }) => !Number.isFinite(value));
		if (word && !unknown) unknown = metaText("{0} line {1}: {2}", entry.name + CYCLE_MACRO_EXTENSION, lineNumber, metaText("KAIJU can't work out {0}.", word.letter + word.raw));
	};
	const trace = buildExecutionTrace(document, { visitLine, maxExecutionSteps: MAX_MACRO_STEPS, localMacros: values, motionOptions: options });
	const problem = describeProblem(entry, trace) || unknown;
	return problem ? { problem } : { blocks };
}

// Why the macro's moves can't be trusted, if they can't. Line numbers are the file's.
function describeProblem(entry, trace) {
	const file = entry.name + CYCLE_MACRO_EXTENSION;
	// A cycle's own alarm can be something only KAIJU can't do, so it isn't said to be the control's.
	if (trace.stop) return metaText("{0} line {1}: {2}", file, trace.stop.line, trace.stop.message.replace(": the control would alarm and stop here.", "."));
	const [assumed] = [...trace.assumptions.keys()];
	if (assumed) return metaText("{0} uses {1}, which it doesn't set.", file, assumed);
	const [problem] = trace.problems;
	return problem ? metaText("{0} line {1}: {2}", file, problem.lineNumber, problem.message) : undefined;
}

setCycleMacroRunner(runCycleMacro);

module.exports = { runCycleMacro };
