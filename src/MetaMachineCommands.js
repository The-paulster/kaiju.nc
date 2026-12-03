// Role: the machine's own command codes (`nonMotionCodes`): G-codes whose words
// are parameters rather than axes, and M-codes reported as events. Owns the list
// format and which words of a block are a command. Nothing here knows what a
// command does.
const { evaluateNumericExpression, readMacroToken, readNumericValueToken } = require("./MetaMacroEngine");
const { G_CODE_OPERATION_DEFINITIONS } = require("./MetaGCodeDialect");
const STATUS_MODAL_GROUPS = require("./MetaModalDefs.json");

const MAX_LIST_LENGTH = 1000;
const NO_CODES = Object.freeze([]);
// Fixed meanings outside the binding tables and MetaModalDefs.json.
const CORE_G_CODES = new Set([0, 1, 2, 3, 4, 10, 28, 30, 44, 46, 52, 53, 65, 66, 66.1, 67, 92]);
const CORE_M_CODES = new Set([0, 1, 2, 6, 30, 97, 98, 99]);
const CORE_MODAL_CODES = new Set(STATUS_MODAL_GROUPS.flatMap(group => Object.keys(group.codes).map(code => `${group.letter}${Number(code)}`)));

// "g0325, M25" -> ["G325", "M25"]. Throws on anything that isn't a G or M code.
function parseMachineCommandCodes(value) {
	if (value === undefined || value === null) return NO_CODES;
	if (typeof value !== "string") throw new Error("Codes that aren't moves must be text, such as G325, M25.");
	if (value.length > MAX_LIST_LENGTH) throw new Error(`Codes that aren't moves can be at most ${MAX_LIST_LENGTH} characters.`);
	const codes = value.split(/[\s,;]+/).filter(Boolean).map(text => {
		const match = /^([GM])(\d{1,6}(?:\.\d{1,3})?)$/i.exec(text);
		if (!match) throw new Error(`"${text.slice(0, 40)}" isn't a G or M code. List codes that aren't moves as G325, M25.`);
		return `${match[1].toUpperCase()}${Number(match[2])}`;
	});
	return [...new Set(codes)];
}

// Throws when a listed code already means something to KAIJU. `machineMode` is
// "mill", a lathe mode or "auto" (both tables are checked).
function checkMachineCommandCodes(value, { gCodeProfile, machineMode } = {}) {
	const codes = parseMachineCommandCodes(value);
	const modes = machineMode === "mill" ? ["mill"] : machineMode === "auto" ? ["mill", "lathe"] : ["lathe"];
	for (const code of codes) {
		const letter = code[0], number = Number(code.slice(1));
		for (const mode of gCodeProfile ? modes : []) {
			for (const [operation, binding] of Object.entries(gCodeProfile.bindings[mode])) {
				if (!binding || (binding.letter || "G") !== letter || Number(binding.code) !== number) continue;
				const label = G_CODE_OPERATION_DEFINITIONS[operation]?.label || operation;
				throw new Error(`${code} can't be listed under codes that aren't moves: it is bound to "${label}" (${mode}) on Controls or Cycles.`);
			}
		}
		if ((letter === "G" ? CORE_G_CODES : CORE_M_CODES).has(number) || CORE_MODAL_CODES.has(code)) {
			throw new Error(`${code} can't be listed under codes that aren't moves: KAIJU already gives it a fixed meaning.`);
		}
	}
	return codes;
}

const parsedLists = new Map();

// The codes in effect. An invalid list is none here; MetaMachineMode reports it.
function getCommandCodes(options) {
	const list = options && options.nonMotionCodes;
	if (!list) return NO_CODES;
	let codes = parsedLists.get(list);
	if (!codes) {
		try { codes = new Set(parseMachineCommandCodes(list)); } catch { codes = new Set(); }
		if (parsedLists.size > 100) parsedLists.clear();
		parsedLists.set(list, codes);
	}
	return codes.size ? codes : NO_CODES;
}

function isMachineCommandWord(word, options) {
	const codes = getCommandCodes(options);
	return codes !== NO_CODES && (word.letter === "G" || word.letter === "M")
		&& Number.isFinite(word.value) && word.value >= 0 && codes.has(`${word.letter}${word.value}`);
}

function getMachineCommandWords(words, options) {
	return getCommandCodes(options) === NO_CODES ? NO_CODES : words.filter(word => isMachineCommandWord(word, options));
}

// Where the turret is after one listed G-code (`afterCode`): X/Y/Z are machine
// positions, U/V/W shifts of X/Y/Z. Each has a number and an optional letter,
// whose word on the block gives the value instead.
const AFTER_AXES = Object.freeze(["X", "Y", "Z", "U", "V", "W"]);
const AFTER_SHIFTS = Object.freeze({ U: "X", V: "Y", W: "Z" });
const AFTER_NUMBER_KEYS = Object.freeze(AFTER_AXES.map(axis => `after${axis}`));
const AFTER_WORD_KEYS = Object.freeze(AFTER_AXES.map(axis => `after${axis}Word`));
const AFTER_DEFAULTS = Object.freeze({
	afterCode: "",
	...Object.fromEntries(AFTER_NUMBER_KEYS.map(key => [key, null])),
	...Object.fromEntries(AFTER_WORD_KEYS.map(key => [key, ""]))
});

// The machine's after-code fields, normalised. Throws on an invalid one.
function normalizeAfterCode(raw) {
	const fields = {};
	const listed = parseMachineCommandCodes(raw.nonMotionCodes);
	const codes = parseMachineCommandCodes(raw.afterCode);
	if (codes.length > 1) throw new Error("Position after a code applies to one code only.");
	fields.afterCode = codes[0] || "";
	if (fields.afterCode && (fields.afterCode[0] !== "G" || !listed.includes(fields.afterCode))) {
		throw new Error(`Position after ${fields.afterCode}: it must be a G-code listed under codes that aren't moves.`);
	}
	const used = new Set();
	for (const axis of AFTER_AXES) {
		const number = raw[`after${axis}`] ?? null;
		if (number !== null && (typeof number !== "number" || !Number.isFinite(number))) throw new Error(`Position after a code: ${axis} must be a number or blank.`);
		const letter = raw[`after${axis}Word`] ?? "";
		if (typeof letter !== "string" || !/^[A-Z]?$/i.test(letter.trim()) || /^[GMNO]$/i.test(letter.trim())) throw new Error(`Position after a code: the letter for ${axis} must be one letter other than G, M, N or O.`);
		fields[`after${axis}`] = number;
		fields[`after${axis}Word`] = letter.trim().toUpperCase();
		if (number !== null || letter.trim()) used.add(axis);
	}
	for (const [shift, axis] of Object.entries(AFTER_SHIFTS)) {
		if (used.has(shift) && used.has(axis)) throw new Error(`Position after a code: fill in ${axis} or ${shift}, not both.`);
	}
	if (used.size && !fields.afterCode) throw new Error("Position after a code: enter the code it applies to.");
	return fields;
}

// For motion options: undefined unless a code and at least one box are set.
function getAfterCodeOptions(machine) {
	if (!machine.afterCode) return undefined;
	const axes = AFTER_AXES.map(axis => ({ axis, number: machine[`after${axis}`] ?? null, letter: machine[`after${axis}Word`] || "" }))
		.filter(item => item.number !== null || item.letter);
	return axes.length ? { code: machine.afterCode, axes } : undefined;
}

// { machine: { z }, shift: { x }, unresolved: ["Z"] } for a block with that code.
// A letter missing from the block falls back to the number; a word that can't be
// resolved leaves the axis where it was.
function readAfterPosition(words, commands, options) {
	const after = options.positionAfterCode;
	if (!after || !commands.some(word => `${word.letter}${word.value}` === after.code)) return undefined;
	const result = { machine: {}, shift: {}, unresolved: [] };
	for (const { axis, number, letter } of after.axes) {
		const word = letter && words.findLast(item => item.letter === letter);
		const value = word ? word.value : number;
		if (value === null) continue;
		if (!Number.isFinite(value)) result.unresolved.push(axis);
		else if (AFTER_SHIFTS[axis]) result.shift[AFTER_SHIFTS[axis].toLowerCase()] = value;
		else result.machine[axis.toLowerCase()] = value;
	}
	return result;
}

// The words that can move or set anything: none of a block with a listed G-code,
// or one placeholder carrying `setPosition` (see readAfterPosition), which
// MetaMotionEngine.applyPositionUpdate applies. A listed M-code has no such
// effect, so its block is unchanged.
function withoutMachineCommandBlock(words, options) {
	const commands = getMachineCommandWords(words, options);
	if (!commands.some(word => word.letter === "G")) return words;
	const setPosition = readAfterPosition(words, commands, options);
	if (!setPosition) return [];
	return [{ letter: "@", raw: "", value: NaN, start: commands[0].start, end: commands[0].end, setPosition }];
}

// [{ code, words: [{ letter, value, raw }] }] in block order. The block's other
// words belong to its first listed G-code, or without one to each listed M-code.
// `isAssumed(raw)` marks a value that only exists because a macro was assumed.
function describeMachineCommands(words, options, isAssumed = () => false) {
	const commands = getMachineCommandWords(words, options);
	if (!commands.length) return NO_CODES;
	const owner = commands.find(word => word.letter === "G");
	const others = words.filter(word => word.letter !== "N" && word.letter !== "O" && !commands.includes(word));
	return commands.map(command => ({
		code: `${command.letter}${command.value}`,
		words: owner && owner !== command ? [] : others.map(({ letter, value, raw }) =>
			({ letter, value: Number.isFinite(value) && !isAssumed(raw) ? value : null, raw }))
	}));
}

// For scanners that read text rather than words, such as MetaToolModel.
function lineHasMachineCommandGCode(codeLine, options, macroValues, macroAliases) {
	if (getCommandCodes(options) === NO_CODES || !/G/i.test(codeLine)) return false;
	let depth = 0;
	for (let index = 0; index < codeLine.length; index++) {
		const character = codeLine[index];
		if (character === "#") {
			const macro = readMacroToken(codeLine, index);
			if (macro) index = macro.end - 1;
		} else if (character === "[") depth++;
		else if (character === "]") depth--;
		else if (depth === 0 && /g/i.test(character) && !/[a-z]/i.test(codeLine[index - 1] || "") && !/[a-z]/i.test(codeLine[index + 1] || "")) {
			const start = index + 1 + codeLine.slice(index + 1).match(/^\s*/)[0].length;
			const token = readNumericValueToken(codeLine, start);
			if (!token) continue;
			const value = evaluateNumericExpression(token.text, macroValues, macroAliases);
			if (isMachineCommandWord({ letter: "G", value }, options)) return true;
			index = token.end - 1;
		}
	}
	return false;
}

module.exports = {
	AFTER_DEFAULTS,
	AFTER_NUMBER_KEYS,
	AFTER_WORD_KEYS,
	normalizeAfterCode,
	getAfterCodeOptions,
	parseMachineCommandCodes,
	checkMachineCommandCodes,
	isMachineCommandWord,
	getMachineCommandWords,
	withoutMachineCommandBlock,
	describeMachineCommands,
	lineHasMachineCommandGCode
};
