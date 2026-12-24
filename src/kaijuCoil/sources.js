// Role: the program's own text for where the tool is, so that what Coil writes from
// there follows the same macros.
const { getPathStep } = require("../MetaExecutionTrace");
const { getProgramStateAtLine, maskCodeLine, parseWords } = require("../MetaMotionEngine");
const { INCREMENTAL_LETTERS } = require("./code");
const { typed, add, show } = require("./terms");

// GOTO, WHILE, IF, END, calls and program ends: the next line needn't run next.
const CONTROL_FLOW = /GOTO|WHILE|\bIF|\bELSE|\bEND|\bDO\d|M0*(?:2|30|9[789])(?!\d)|G0*6[56](?!\d)/i;
// An axis last programmed further back than this is taken as a number.
const MOST_STEPS = 3000;
// #101, #101+5. and so on; more moves than this are not added up.
const MOST_PARTS = 6;

// For x, y, z and f in a state: the expression with macros that put it there, "" when it
// has none, or undefined when macros moved it in a way that can't be written.
function readSources(program, state, lineNumber, execution) {
	const found = { x: { letter: "X" }, y: { letter: "Y" }, z: { letter: "Z" }, f: { letter: "F" } };
	const open = new Set(Object.values(found));
	for (const item of open) item.parts = [];
	let incremental = state.distanceMode === "incremental";
	for (const { line, text, before } of readBack(program, lineNumber, execution)) {
		const letters = [...open].flatMap(item => [item.letter, program.lathe && INCREMENTAL_LETTERS[item.letter]]).filter(Boolean);
		const mode = /G0*9[01](?!\d|\.[1-9])/i.test(text);
		if (!mode && !letters.some(letter => text.toUpperCase().includes(letter)) || /^\s*#/.test(text)) continue;
		const code = maskCodeLine(text, program.options);
		if (CONTROL_FLOW.test(code)) continue;
		const words = parseWords(code, new Map(state.macroValues), state.macroAliases);
		for (const { letter, value } of words) if (letter === "G" && (value === 90 || value === 91)) incremental = value === 91;
		for (const item of open) {
			const word = words.filter(({ letter }) => letter === item.letter || program.lathe && letter === INCREMENTAL_LETTERS[item.letter]).pop();
			if (!word) continue;
			item.parts.unshift(word.raw);
			const isTravel = item.letter !== "F" && (incremental || word.letter !== item.letter);
			if (!isTravel || item.parts.length > MOST_PARTS) open.delete(item);
			if (isTravel && item.parts.length > MOST_PARTS) item.tooMany = true;
		}
		if (!open.size) break;
		if (mode) incremental = getProgramStateAtLine(program.document, line, program.options, before).distanceMode === "incremental";
	}
	const wanted = { x: state.position.x, y: state.position.y, z: state.position.z, f: state.feed };
	const result = {};
	for (const [name, { parts, tooMany }] of Object.entries(found)) {
		if (!parts.some(part => /[#[]/.test(part))) {
			result[name] = "";
			continue;
		}
		if (tooMany) continue;
		const text = parts.length === 1 && /^#\w+$/.test(parts[0]) ? parts[0] : show(parts.map(part => typed(part, program.evaluate)).reduce(add));
		// Changed since, or not a plain position.
		if (Math.abs(program.evaluate(text, undefined, name.toUpperCase()) - wanted[name]) < (name === "f" ? 1e-7 : 1e-4)) result[name] = text;
	}
	return result;
}

// The lines that ran before a line, last one first.
function* readBack({ document }, lineNumber, execution) {
	if (execution) {
		for (let step = execution.step - 1; step >= Math.max(0, execution.step - MOST_STEPS); step--) {
			const { lineNumber: line, text } = getPathStep(execution.path, step);
			yield { line, text: text === undefined ? document.lineAt(line).text : text, before: { ...execution, step } };
		}
		return;
	}
	for (let line = lineNumber - 1; line >= Math.max(0, lineNumber - MOST_STEPS); line--) {
		const { text } = document.lineAt(line);
		if (CONTROL_FLOW.test(text.replace(/\(.*?\)/g, ""))) return;
		yield { line, text };
	}
}

module.exports = { CONTROL_FLOW, readSources };
