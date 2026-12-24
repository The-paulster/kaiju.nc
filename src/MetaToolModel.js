// Role: parse and model tool ranges/colors for Sense, Vision, and Rangefinder features.
// Keep editor decorations in kaijuWarpaint/index.js.
const { maskDeletedBlock, maskProtectedRanges, maskSemicolonComment } = require("./MetaTextRanges");
const {
	buildMacroAliasMap,
	evaluateNumericExpression,
	applyMachineMacroRules,
	readBracketToken,
	readMacroToken,
	readNumericValueToken,
	findMacroAssignments,
	setMacroValue
} = require("./MetaMacroEngine");

const { lineHasMachineCommandGCode } = require("./MetaMachineCommands");

const TOOL_COLORS = [
	"#8f4f4f",
	"#5f7d59",
	"#4f6f93",
	"#8f704e",
	"#765c8d",
	"#5f8491",
	"#9a8648",
	"#8b625b",
	"#6f678c",
	"#4f8574",
	"#81677d",
	"#69784f",
	"#806448",
	"#557484",
	"#855970",
	"#646b82"
];

// `options` are the machine's motion options: T on one of the machine's own
// command blocks is a parameter, not a tool.
function getToolRanges(document, options) {
	const toolCalls = [];
	// One name and colour for a tool, however it's written: { tool, colorIndex }.
	const tools = new Map();
	const macroValues = applyMachineMacroRules(new Map(), { signedAngles: options && options.signedAngles });
	const macroAliases = buildMacroAliasMap(document);
	const readTool = createToolReader(changesToolOnM6(document, options), options);

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const codeLine = maskComments(document.lineAt(lineNumber).text, options);
		const change = readTool(codeLine, macroValues, macroAliases, lineNumber);

		if (change) {
			const { tool, calledAt } = change;
			const key = getToolKey(tool, options);
			if (!tools.has(key)) tools.set(key, { tool, colorIndex: tools.size % TOOL_COLORS.length });
			// Named by its first call with an offset: T0101, not the T0100 that indexed to it.
			const known = tools.get(key);
			if (isOffsetCancel(known.tool, options)) known.tool = tool;
			toolCalls.push({ known, lineNumber, calledAt });
		}

		trackMacroAssignments(codeLine, macroValues, macroAliases);
	}

	return toolCalls.map((toolCall, index) => {
		const nextToolCall = toolCalls[index + 1];

		return {
			tool: toolCall.known.tool,
			colorIndex: toolCall.known.colorIndex,
			startLine: toolCall.lineNumber,
			endLine: nextToolCall ? nextToolCall.lineNumber - 1 : document.lineCount - 1,
			// The line of a T word that M6 followed later.
			...(toolCall.calledAt !== toolCall.lineNumber && { calledAt: toolCall.calledAt })
		};
	});
}

function maskComments(line, options) {
	const text = maskProtectedRanges(line);
	const code = options && options.semicolonMode === "comment" ? maskSemicolonComment(text) : text;
	return options && options.blockDelete ? maskDeletedBlock(code) : code;
}

const LETTERS = /[A-Z]+\s*/iy;
const MACRO_CALL = /G\s*0*6(?:5|6(?:\.1)?)(?![\d.])/iy;

// The value of the block's first T word (`token`), and whether it has M6. Words may be
// packed (N10T1M6); a letter inside a macro name, brackets or a longer word is no word,
// and after a macro call T and M are arguments.
function readToolWords(codeLine) {
	const found = { token: undefined, hasM6: false };
	if (!/T\s*[-+.\d#[]|M\s*0*6/i.test(codeLine)) return found;
	for (let index = 0; index < codeLine.length;) {
		const skipped = readMacroToken(codeLine, index) || readBracketToken(codeLine, index);
		if (skipped) { index = skipped.end; continue; }
		LETTERS.lastIndex = MACRO_CALL.lastIndex = index;
		const letters = LETTERS.exec(codeLine);
		if (!letters) { index++; continue; }
		if (MACRO_CALL.test(codeLine)) return found;
		index += letters[0].length;
		const word = /^(?:THEN|ELSE)?([MT])$/i.exec(letters[0].trimEnd());
		const token = word && readNumericValueToken(codeLine, index);
		if (!token) continue;
		if (/M/i.test(word[1])) found.hasM6 = found.hasM6 || Number(token.text) === 6;
		else found.token = found.token || token;
	}
	return found;
}

function hasToolChangeCode(codeLine) {
	return readToolWords(codeLine).hasM6;
}

// Whether T only selects the next tool and M6 changes to it: on a mill, in a program
// with an M6, in the document or in a file its trace ran. Elsewhere T is the change.
function changesToolOnM6(document, options, executionEntries = []) {
	if (!options || options.machineMode !== "mill") return false;
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		if (hasToolChangeCode(maskComments(document.lineAt(lineNumber).text, options))) return true;
	}
	return executionEntries.some(entry => entry.external && hasToolChangeCode(maskComments(entry.sourceLine, options)));
}

// Reads blocks in the order they run. The result is the tool a block changes to and
// the line of its T word, { tool, calledAt }, or undefined.
function createToolReader(onM6, options) {
	let selected, current;
	return (codeLine, macroValues, macroAliases, lineNumber) => {
		const tool = findToolCall(codeLine, macroValues, macroAliases, options);
		// T0100 at the end of T0101 only cancels its offset.
		if (tool && !(isOffsetCancel(tool, options) && getToolKey(tool, options) === current)) selected = { tool, calledAt: lineNumber };
		if (!selected || (onM6 && !hasToolChangeCode(codeLine))) return undefined;
		const change = selected;
		selected = undefined;
		current = getToolKey(change.tool, options);
		return change;
	};
}

const isTurret = options => Boolean(options && options.machineMode && options.machineMode !== "mill");

// The same for every way to write one tool: its number, or on a lathe its station, whose
// offset is the last two of three or four digits (T0101, T101, T0102 and T1).
function getToolKey(tool, options) {
	const digits = /^T(\d+)$/.exec(tool)?.[1];
	return digits === undefined ? tool : `T${Number(isTurret(options) && digits.length > 2 ? digits.slice(0, -2) : digits)}`;
}

function isOffsetCancel(tool, options) {
	return isTurret(options) && /^T\d{1,2}00$/.test(tool);
}

function findToolCall(codeLine, macroValues, macroAliases, options) {
	const { token } = readToolWords(codeLine);
	if (!token || lineHasMachineCommandGCode(codeLine, options, macroValues, macroAliases)) return "";
	// Preserve the existing four-digit literal tool convention.
	const toolText = /^\d/.test(token.text) ? token.text.match(/^\d{1,4}/)[0] : token.text;
	const toolCode = resolveToolCode(toolText, macroValues, macroAliases);
	// On a lathe T0 cancels the offset and the turret stays. On a mill T0 M6 empties the spindle.
	if (options && options.machineMode && options.machineMode !== "mill" && /^0+$/.test(toolCode)) return "";

	return toolCode ? `T${toolCode}` : "";
}

function resolveToolCode(toolText, macroValues, macroAliases) {
	const trimmedToolText = toolText.trim();

	if (/^\d{1,4}$/.test(trimmedToolText)) {
		return normalizeToolDigits(trimmedToolText);
	}

	const expression = trimmedToolText.startsWith("[") && trimmedToolText.endsWith("]")
		? trimmedToolText.slice(1, -1)
		: trimmedToolText;
	const numericValue = evaluateNumericExpression(expression, macroValues, macroAliases);

	if (!Number.isFinite(numericValue)) {
		return trimmedToolText;
	}

	return normalizeToolDigits(String(Math.trunc(Math.abs(numericValue))));
}

function normalizeToolDigits(digits) {
	if (digits.length <= 4) {
		return digits;
	}

	return digits.slice(-4);
}

function trackMacroAssignments(codeLine, macroValues, macroAliases) {
	for (const assignment of findMacroAssignments(codeLine)) {
		const numericValue = evaluateNumericExpression(assignment.value, macroValues, macroAliases);
		setMacroValue(macroValues, assignment.macro, numericValue, macroAliases);
	}
}

module.exports = {
	TOOL_COLORS,
	changesToolOnM6,
	createToolReader,
	getToolKey,
	findToolCall,
	hasToolChangeCode,
	getToolRanges
};
