// Role: parse and model tool ranges/colors for Sense, Vision, and Rangefinder features.
// Keep editor decorations in kaijuWarpaint/index.js.
const { maskProtectedRanges } = require("./MetaTextRanges");
const {
	buildMacroAliasMap,
	evaluateNumericExpression,
	applyMachineMacroRules,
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
	const toolColorIndexes = new Map();
	const macroValues = applyMachineMacroRules(new Map(), { signedAngles: options && options.signedAngles });
	const macroAliases = buildMacroAliasMap(document);

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const codeLine = maskProtectedRanges(document.lineAt(lineNumber).text);
		const tool = findToolCall(codeLine, macroValues, macroAliases, options);

		if (tool) {
			if (!toolColorIndexes.has(tool)) {
				toolColorIndexes.set(tool, toolColorIndexes.size % TOOL_COLORS.length);
			}

			toolCalls.push({
				tool,
				colorIndex: toolColorIndexes.get(tool),
				lineNumber
			});
		}

		trackMacroAssignments(codeLine, macroValues, macroAliases);
	}

	return toolCalls.map((toolCall, index) => {
		const nextToolCall = toolCalls[index + 1];

		return {
			tool: toolCall.tool,
			colorIndex: toolCall.colorIndex,
			startLine: toolCall.lineNumber,
			endLine: nextToolCall ? nextToolCall.lineNumber - 1 : document.lineCount - 1
		};
	});
}

const MACRO_CALL = /G\s*0*6(?:5|6(?:\.1)?)(?![\d.])/i;

function findToolCall(codeLine, macroValues, macroAliases, options) {
	const match = /\bT\s*/i.exec(codeLine);
	// T in a macro call is an argument.
	if (!match || MACRO_CALL.test(codeLine.slice(0, match.index))) return "";
	const token = readNumericValueToken(codeLine, match.index + match[0].length);
	if (!token || lineHasMachineCommandGCode(codeLine, options, macroValues, macroAliases)) return "";
	// Preserve the existing four-digit literal tool convention.
	const toolText = /^\d/.test(token.text) ? token.text.match(/^\d{1,4}/)[0] : token.text;
	const toolCode = resolveToolCode(toolText, macroValues, macroAliases);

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
	findToolCall,
	getToolRanges
};
