// Role: own KAIJU Reconstructor document formatting rules. Keep default options
// in options.js and command-palette option UI in command.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");
const { getMachineModeForDocument } = require("../MetaMachineMode");
const { G_CODE_OPERATIONS, getPreferredGCodeBinding, resolveGCodeOperations } = require("../MetaGCodeDialect");
const { getWholeNumberWordRanges, createActiveCycleReader, maskCodeLine, parseWords } = require("../MetaMotionEngine");
const { readCall } = require("../MetaSubprograms");
const {
	findBlockSemicolon,
	getCommentRanges,
	getAngleBracketRanges,
	isInsideRange,
	maskProtectedRanges
} = require("../MetaTextRanges");

function registerFormatter(context) {
	const disposable = vscode.languages.registerDocumentFormattingEditProvider(
		{ language: "gcode", scheme: "*" },
		{
			provideDocumentFormattingEdits(document) {
				const options = getFormattingOptions(document);

				if (!options.enabled) {
					return [];
				}

				const originalText = document.getText();
				const formattedText = formatDocumentText(originalText, options);

				if (formattedText === originalText) {
					return [];
				}

				return makeFormatEdits(document, formattedText).map(({ range, text }) => vscode.TextEdit.replace(range, text));
			}
		}
	);

	context.subscriptions.push(disposable);
}

function getFormattingOptions(document, overrides = {}) {
	const config = vscode.workspace.getConfiguration("kaijuNC.format", document.uri);
	const machineMode = getMachineModeForDocument(document);
	const machineSettings = machineMode.machineSettings;
	const options = {
		// Word meanings that depend on the machine (canned-cycle repeat counts).
		machineMode: machineMode.profile && machineMode.profile.id,
		gCodeDialectId: machineMode.gCodeDialectId,
		semicolonMode: (machineSettings && machineSettings.semicolonMode) || "endOfBlock",
		enabled: config.get("enabled", getSettingDefault("kaijuNC.format.enabled")),
		decimalPlaces: clampNumber(config.get("decimalPlaces", getSettingDefault("kaijuNC.format.decimalPlaces")), 0, 9),
		addMissingDecimal: config.get("addMissingDecimal", getSettingDefault("kaijuNC.format.addMissingDecimal")),
		decimalAddressLetters: config.get("decimalAddressLetters", getSettingDefault("kaijuNC.format.decimalAddressLetters")),
		autoSemicolon: machineSettings ? machineSettings.requiresSemicolons : config.get("autoSemicolon", getSettingDefault("kaijuNC.format.autoSemicolon")),
		addPercentDelimiters: !!(machineSettings && machineSettings.requiresPercentDelimiters),
		normalizeToolCodes: config.get("normalizeToolCodes", getSettingDefault("kaijuNC.format.normalizeToolCodes")),
		leadingWhitespace: config.get("leadingWhitespace", getSettingDefault("kaijuNC.format.leadingWhitespace")),
		softTabSize: config.get("softTabSize", getSettingDefault("kaijuNC.format.softTabSize")),
		...overrides
	};

	return {
		...options,
		decimalPlaces: clampNumber(options.decimalPlaces, 0, 9),
		leadingWhitespace: normalizeLeadingWhitespaceMode(options.leadingWhitespace),
		softTabSize: normalizeSoftTabSize(options.softTabSize)
	};
}

// The program's lines are replaced one for one, and added % lines are edits of their own,
// so that whatever follows a line (a report on a selection, a pinned line) stays on it.
function makeFormatEdits(document, formattedText) {
	const originalText = document.getText();
	const newline = originalText.includes("\r\n") ? "\r\n" : "\n";
	const before = originalText.split(/\r?\n/), after = formattedText.split(/\r?\n/);
	const range = (startLine, startCharacter, endLine, endCharacter) => new vscode.Range(startLine, startCharacter, endLine, endCharacter);
	const lastLine = before.length - 1;
	const whole = [{ range: range(0, 0, lastLine, before[lastLine].length), text: formattedText }];
	const first = before.findIndex(line => line.trim());
	const last = before.findLastIndex(line => line.trim());
	// Only addPercentDelimiters moves lines: it drops blank ones at both ends and starts with %.
	const added = isPercentDelimiter(before[first] || "") ? 0 : 1;
	if (first < 0 || after[0] !== "%" || (before.length === after.length && added === first)) return whole;
	const body = after.slice(added, added + last - first + 1);
	const rest = after.slice(added + body.length);
	if (body.length !== last - first + 1 || !["", "%"].includes(rest.filter(Boolean).join())) return whole;
	return [
		{ range: range(0, 0, first, 0), text: added ? `%${newline}` : "" },
		{ range: range(first, 0, last, before[last].length), text: body.join(newline) },
		{ range: range(last, before[last].length, lastLine, before[lastLine].length), text: rest.map(line => newline + line).join("") }
	].filter(edit => edit.text || !edit.range.isEmpty);
}

function formatDocumentText(text, options) {
	options = {
		...options,
		leadingWhitespace: normalizeLeadingWhitespaceMode(options && options.leadingWhitespace),
		softTabSize: normalizeSoftTabSize(options && options.softTabSize)
	};

	let formattedText = text;

	formattedText = normalizeNestedCommentParentheses(formattedText, options);

	// Built-in KAIJU.NC Formatting Standard.
	formattedText = applyFormattingStandard(formattedText, options);

	// Built-in CNC decimal formatting.
	formattedText = formatDecimalPlaces(
		formattedText,
		options.decimalPlaces,
		options.addMissingDecimal,
		options.decimalAddressLetters,
		options
	);

	formattedText = formatMacroMathNumbers(
		formattedText,
		options.decimalPlaces,
		options.addMissingDecimal,
		options
	);

	if (options.addPercentDelimiters) {
		formattedText = addPercentDelimiters(formattedText);
	}

	if (options.autoSemicolon && options.semicolonMode !== "comment") {
		formattedText = addSemicolonsBeforeComments(formattedText);
	}

	formattedText = indentLoopBlocks(formattedText, options.leadingWhitespace, options.softTabSize, options);
	if (options.addPercentDelimiters && formattedText && /\r?\n$/.test(text)) {
		formattedText += text.includes("\r\n") ? "\r\n" : "\n";
	}

	return formattedText;
}

function normalizeNestedCommentParentheses(text, options) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";

	return text
		.split(/\r?\n/)
		.map(line => normalizeNestedCommentParenthesesInLine(line, options))
		.join(newline);
}

function normalizeNestedCommentParenthesesInLine(line, options) {
	const semicolonComment = options && options.semicolonMode === "comment";
	let result = "";
	let commentDepth = 0;
	let insideAngleBrackets = false;

	for (let index = 0; index < line.length; index++) {
		const character = line[index];

		if (semicolonComment && character === ";" && commentDepth === 0 && !insideAngleBrackets) {
			result += line.slice(index);
			break;
		}

		if (character === "<" && commentDepth === 0) {
			insideAngleBrackets = true;
			result += character;
			continue;
		}

		if (character === ">" && insideAngleBrackets) {
			insideAngleBrackets = false;
			result += character;
			continue;
		}

		if (insideAngleBrackets) {
			result += character;
			continue;
		}

		if (character === "(") {
			result += commentDepth === 0 ? "(" : "[";
			commentDepth++;
			continue;
		}

		if (character === ")" && commentDepth > 0) {
			result += commentDepth === 1 ? ")" : "]";
			commentDepth--;
			continue;
		}

		result += character;
	}

	// An unclosed "(" has no pair: the first ")" already ends the comment.
	return commentDepth > 0 ? line : result;
}

function applyFormattingStandard(text, options) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";

	return text
		.split(/\r?\n/)
		.map(line => formatStandardLine(line, options))
		.join(newline);
}

function formatStandardLine(line, options) {
	const leadingWhitespace = getLeadingWhitespace(line);
	const body = line.slice(leadingWhitespace.length);
	const protectedRanges = [
		...getCommentRanges(body),
		...getAngleBracketRanges(body),
		...getSemicolonCommentRanges(body, options)
	];
	const segments = splitLineByProtectedRanges(body, protectedRanges);
	let result = "";

	for (const segment of segments) {
		if (!segment.protected) {
			const formattedSegment = formatCodeSegment(segment.text, options);

			if (formattedSegment && result.endsWith(")") && !formattedSegment.startsWith(";")) {
				result += " ";
			}

			result += formattedSegment;
			continue;
		}

		if (segment.text.startsWith("(") || (options && options.semicolonMode === "comment" && segment.text.startsWith(";"))) {
			const trimmedResult = result.trimEnd();

			if (trimmedResult) {
				result = trimmedResult + " ";
			}
		}

		result += segment.text;
	}

	const formattedBody = result.trimEnd();

	if (!formattedBody) {
		return "";
	}

	return formatLeadingWhitespace(leadingWhitespace, options.leadingWhitespace, options.softTabSize) + formattedBody;
}

function formatCodeSegment(text, options) {
	const protectedOutput = protectDataOutput(text);
	const protectedAliases = protectNamedMacroAliases(protectedOutput.text);
	let result = protectedAliases.text.toUpperCase();

	result = normalizeControlWordSpacing(result);
	result = addSpacesBetweenAddressWords(result);
	result = normalizeGAndMCodes(result);

	if (options.normalizeToolCodes) {
		result = normalizeToolCodes(result);
	}

	result = normalizeOptionalBlockSkipSpacing(result);
	// The number in N10 /2 is a skip level, not a divisor.
	const blockSkip = (result.match(BLOCK_SKIP_PREFIX) || [""])[0];
	result = blockSkip + spaceMacroOperators(result.slice(blockSkip.length));
	result = result.replace(/[ \t]+/g, " ");
	result = normalizeControlWordSpacing(result);
	result = restoreNamedMacroAliases(result, [...protectedAliases.tokens, ...protectedOutput.tokens]);

	return result.trim();
}

function protectDataOutput(text) {
	const tokens = [];
	const protectedText = splitLineByProtectedRanges(text, getDataOutputRanges(text))
		.map(segment => {
			if (!segment.protected) return segment.text;
			const token = `__KAIJU_OUTPUT_${tokens.length}__`;
			tokens.push({ token, macro: segment.text });
			return token;
		})
		.join("");

	return { text: protectedText, tokens };
}

function protectNamedMacroAliases(text) {
	const tokens = [];
	const protectedText = text.replace(/#(?:[A-Za-z_][A-Za-z0-9_]*)/g, macro => {
		const token = `__KAIJU_ALIAS_${tokens.length}__`;
		tokens.push({ token, macro });
		return token;
	});

	return { text: protectedText, tokens };
}

function restoreNamedMacroAliases(text, tokens) {
	return tokens.reduce((result, item) => {
		return result.replace(item.token, () => item.macro);
	}, text);
}

function normalizeControlWordSpacing(text) {
	let result = text;

	result = result.replace(/\bWHIL\s+E(?=\s*\[)/g, "WHILE");
	result = result.replace(/\bI\s+F(?=\s*\[)/g, "IF");
	result = result.replace(/\bFU\s+P(?=\s*\[)/g, "FUP");
	result = result.replace(/\bWHILE\s+(?=\[)/g, "WHILE");
	result = result.replace(/\bIF\s+(?=\[)/g, "IF");
	result = result.replace(/\bFUP\s+(?=\[)/g, "FUP");
	result = result.replace(/\bDO\s+(\d+)(?:\.0+)?\b/g, "DO$1");
	result = result.replace(/\bEND\s+(\d+)(?:\.0+)?\b/g, "END$1");
	result = result.replace(/\bGOTO\s+([-+]?\d+)\.0+\b/g, "GOTO $1");

	return result;
}

function normalizeOptionalBlockSkipSpacing(text) {
	return text.replace(/^((?:N\s*\d+\s*)?\/)\s+/, "$1");
}

function normalizeGAndMCodes(text) {
	return text.replace(/\b([GM])(\d)(?!\d)/g, (fullMatch, letter, digit) => {
		return `${letter}0${digit}`;
	});
}

function normalizeToolCodes(text) {
	return text.replace(/\bT(\d{1,4})(?!\d)/g, (fullMatch, digits) => {
		if (digits.length <= 2) {
			return `T${digits.padStart(2, "0")}`;
		}

		if (digits.length === 3) {
			return `T${digits.padStart(4, "0")}`;
		}

		return fullMatch;
	});
}

function addSpacesBetweenAddressWords(text) {
	let result = "";

	for (let i = 0; i < text.length; i++) {
		if (shouldInsertSpaceBeforeCommaAddress(text, i, result) || shouldInsertSpaceBeforeAddressWord(text, i, result)) {
			result += " ";
		}

		result += text[i];
	}

	return result;
}

function shouldInsertSpaceBeforeCommaAddress(text, index, outputText) {
	if (text[index] !== ",") {
		return false;
	}

	if (text[index + 1] !== "R" && text[index + 1] !== "C") {
		return false;
	}

	if (!startsAddressValue(text, index + 2)) {
		return false;
	}

	return Boolean(outputText) && !/\s$/.test(outputText) && !outputText.endsWith("/");
}

function shouldInsertSpaceBeforeAddressWord(text, index, outputText) {
	if (!isAddressLetter(text[index])) {
		return false;
	}

	if (!startsAddressValue(text, index + 1)) {
		return false;
	}

	if (!outputText || /\s$/.test(outputText) || outputText.endsWith("/")) {
		return false;
	}

	if (outputText.endsWith(",") && (text[index] === "R" || text[index] === "C")) {
		return false;
	}

	return !/[A-Z]$/.test(outputText);
}

function isAddressLetter(character) {
	// Not E: packed after a number it is an exponent, 1.5E-2.
	return /^[GMXYZUVWABCDIJKRFLNPQTSH]$/.test(character);
}

function startsAddressValue(text, index) {
	const character = text[index];

	if (!character) {
		return false;
	}

	if (character === "#" || character === "[") {
		return true;
	}

	if (character === "+" || character === "-") {
		return /^[\d.#[]$/.test(text[index + 1] || "");
	}

	return /^[\d.]$/.test(character);
}

function spaceMacroOperators(text) {
	let result = text;
	const functionStart = "(?:SIN|COS|TAN|ASIN|ACOS|ATAN|ATN|SQRT|SQR|ABS|ROUND|RND|FIX|FUP|LN|EXP|POW)(?=\\[)";
	const operandEnd = "(?:#\\d+|__KAIJU_ALIAS_\\d+__|\\]|(?:\\d+(?:\\.\\d*)?|\\.\\d+))";
	const operandStart = `(?:#|__KAIJU_ALIAS_\\d+__|\\[|\\d|\\.|${functionStart})`;

	result = result.replace(new RegExp(`(${operandEnd})\\s*([*/])\\s*(?=${operandStart})`, "g"), "$1 $2 ");
	result = result.replace(new RegExp(`(${operandEnd})\\s*([+-])\\s*(?=${operandStart})`, "g"), "$1 $2 ");
	result = result.replace(/[ \t]*=[ \t]*/g, " = ");

	return result;
}

function formatMacroMathNumbers(text, decimalPlaces, addMissingDecimal, options) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const readActiveCycle = createActiveCycleReader(options);

	return text
		.split(/\r?\n/)
		.map(line => formatMacroMathNumbersInLine(line, decimalPlaces, addMissingDecimal, options, readActiveCycle(line)))
		.join(newline);
}

function formatMacroMathNumbersInLine(line, decimalPlaces, addMissingDecimal, options, activeCycle) {
	if (!line.includes("#")) {
		return line;
	}

	const protectedRanges = [
		...getCommentRanges(line),
		...getAngleBracketRanges(line),
		...getSemicolonCommentRanges(line, options),
		...getDataOutputRanges(line),
		...getToolLengthOffsetWordRanges(line, options),
		...getSubprogramSequenceWordRanges(line, options),
		...getWholeNumberWordRanges(line, options, activeCycle),
		...getBlockSkipPrefixRanges(line)
	];
	const segments = splitLineByProtectedRanges(line, protectedRanges);

	return segments
		.map(segment => {
			if (segment.protected || !segment.text.includes("#")) {
				return segment.text;
			}

			const protectedGotoTargets = protectGotoTargets(segment.text);
			const formattedText = formatNumbersInsideExpression(
				protectedGotoTargets.text,
				decimalPlaces,
				addMissingDecimal,
				options.decimalAddressLetters
			);

			return restoreGotoTargets(formattedText, protectedGotoTargets.targets);
		})
		.join("");
}

function protectGotoTargets(text) {
	const targets = [];
	const protectedText = text.replace(/\bGOTO\s+([-+]?(?:\d+(?:\.\d*)?|\.\d+))/gi, (fullMatch, target) => {
		const token = `__KAIJU_GOTO_TARGET_${targets.length}__`;
		targets.push(normalizeGotoTarget(target));
		return fullMatch.replace(target, token);
	});

	return {
		text: protectedText,
		targets
	};
}

function restoreGotoTargets(text, targets) {
	return targets.reduce((result, target, index) => {
		return result.replace(`__KAIJU_GOTO_TARGET_${index}__`, target);
	}, text);
}

function normalizeGotoTarget(target) {
	const number = Number(target);

	if (Number.isInteger(number)) {
		return String(number);
	}

	return target;
}

function formatDecimalPlaces(text, decimalPlaces, addMissingDecimal, addressLetters, wordOptions = {}) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const readActiveCycle = createActiveCycleReader(wordOptions);

	return text
		.split(/\r?\n/)
		.map(line => formatLineDecimals(line, decimalPlaces, addMissingDecimal, addressLetters, wordOptions, readActiveCycle(line)))
		.join(newline);
}

function formatLineDecimals(line, decimalPlaces, addMissingDecimal, addressLetters, wordOptions = {}, activeCycle = undefined) {
	let protectedRanges = [
		...getCommentRanges(line),
		...getAngleBracketRanges(line),
		...getSemicolonCommentRanges(line, wordOptions),
		...getDataOutputRanges(line),
		...getToolLengthOffsetWordRanges(line, wordOptions),
		...getSubprogramSequenceWordRanges(line, wordOptions),
		...getWholeNumberWordRanges(line, wordOptions, activeCycle)
	];

	const addressClass = escapeForCharClass(addressLetters);

	// Case 1:
	// Direct address values:
	// X0.06  -> X0.060
	// X1     -> X1.000
	// Z-2    -> Z-2.000
	//
	// Does not touch:
	// G1, M3, N100, O1000, #100
	const directAddressRegex = new RegExp(
		`\\b([${addressClass}])([-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))(?![.\\dA-Za-z_])`,
		"gi"
	);

	line = line.replace(directAddressRegex, (fullMatch, address, numberText, offset) => {
		if (line[offset - 1] === "#" || isInsideRange(offset, protectedRanges)) {
			return fullMatch;
		}

		return address + formatNumberLiteral(numberText, decimalPlaces, addMissingDecimal);
	});
	if (!line.includes("[")) return line;
	protectedRanges = [
		...getCommentRanges(line),
		...getAngleBracketRanges(line),
		...getSemicolonCommentRanges(line, wordOptions),
		...getDataOutputRanges(line),
		...getToolLengthOffsetWordRanges(line, wordOptions),
		...getSubprogramSequenceWordRanges(line, wordOptions),
		...getWholeNumberWordRanges(line, wordOptions, activeCycle)
	];

	// Case 2:
	// Address bracket expressions (including nested brackets):
	// X[#100 + 0.06]      -> X[#100 + 0.060]
	// X[SIN[30] + COS[60]] -> X[SIN[30.000] + COS[60.000]]
	//
	// Does not touch macro variable IDs:
	// #100 stays #100
	const bracketAddressStartRegex = new RegExp(
		`\\b([${addressClass}])[-+]?\\[`,
		"gi"
	);
	let result = "";
	let cursor = 0;
	let match;

	while ((match = bracketAddressStartRegex.exec(line)) !== null) {
		const addressStart = match.index;
		const openBracketIndex = addressStart + match[0].length - 1;

		if (line[addressStart - 1] === "#" || isInsideRange(addressStart, protectedRanges)) {
			continue;
		}

		const closeBracketIndex = findMatchingBracketEnd(line, openBracketIndex);
		if (closeBracketIndex === -1) {
			continue;
		}

		const innerStart = openBracketIndex + 1;
		const innerRanges = protectedRanges
			.filter(range => range.end >= innerStart && range.start < closeBracketIndex)
			.map(range => ({
				start: Math.max(range.start, innerStart) - innerStart,
				end: Math.min(range.end, closeBracketIndex - 1) - innerStart
			}));
		const expression = line.slice(innerStart, closeBracketIndex);
		const formattedExpression = splitLineByProtectedRanges(expression, innerRanges)
			.map(segment => segment.protected
				? segment.text
				: formatNumbersInsideExpression(segment.text, decimalPlaces, addMissingDecimal))
			.join("");

		result += line.slice(cursor, innerStart) + formattedExpression + "]";
		cursor = closeBracketIndex + 1;
		bracketAddressStartRegex.lastIndex = cursor;
	}

	return cursor === 0 ? line : result + line.slice(cursor);
}

function getSemicolonCommentRanges(line, options) {
	if (!options || options.semicolonMode !== "comment") {
		return [];
	}

	const semicolonIndex = findBlockSemicolon(line);
	return semicolonIndex === -1 ? [] : [{ start: semicolonIndex, end: line.length - 1 }];
}

const BLOCK_SKIP_PREFIX = /^\s*(?:N\s*\d+\s*)?\/\s*[1-9]?(?![.\d])/i;

function getBlockSkipPrefixRanges(line) {
	const match = maskProtectedRanges(line).match(BLOCK_SKIP_PREFIX);
	return match ? [{ start: match[0].indexOf("/"), end: match[0].length - 1 }] : [];
}

// DPRNT[X#100[53]] and BPRNT[...] send their text out as written, with digit
// counts in the inner brackets.
function getDataOutputRanges(line) {
	if (!/PRNT/i.test(line)) return [];
	const code = maskProtectedRanges(line);
	return [...code.matchAll(/(?<![#A-Za-z_])[BD]PRNT\s*\[/gi)].map(match => {
		const start = match.index + match[0].length - 1;
		const closeIndex = findMatchingBracketEnd(code, start);
		return { start, end: closeIndex === -1 ? line.length - 1 : closeIndex };
	});
}

// M98 H21 starts at N21: that H is a whole number too.
function getSubprogramSequenceWordRanges(line, options = {}) {
	const code = maskCodeLine(line, options);
	if (!/H/i.test(code)) return [];
	const callCode = getPreferredGCodeBinding(G_CODE_OPERATIONS.SUBPROGRAM_CALL, options)?.code;
	return readCall(code, { callCode })?.kind === "call" ? getHWordRanges(code) : [];
}

const MACRO_CALLS = [G_CODE_OPERATIONS.MACRO_CALL, G_CODE_OPERATIONS.MODAL_MACRO_CALL, G_CODE_OPERATIONS.BLOCK_MACRO_CALL];

// On a mill every H names an offset, except as a macro argument: G49 H0, G37 Z-200. H08, or H1 on its own
// line. On a lathe H is a C move, except after a tool-length code.
function getToolLengthOffsetWordRanges(line, options = {}) {
	const code = maskProtectedRanges(line);
	if (options.machineMode === "mill") {
		const macroCallStart = findMacroCallStart(code, options);
		return getHWordRanges(code).filter(range => range.start < macroCallStart);
	}
	const toolLengthCode = code.match(/(?<![#A-Za-z0-9_])[Gg]\s*0*4(?:3(?:\.[1245])?|4)(?![\d.A-Za-z_])/);
	return toolLengthCode ? getHWordRanges(code).filter(range => range.start > toolLengthCode.index) : [];
}

// Everything after G65 or G66 is an argument.
function findMacroCallStart(code, options) {
	const call = resolveGCodeOperations(parseWords(code), options).find(match => MACRO_CALLS.includes(match.operation));
	return call ? call.word.start : Infinity;
}

function getHWordRanges(code) {
	const ranges = [];
	for (const match of code.matchAll(/(?<![#A-Za-z0-9_])[Hh]\s*(?=[-+#.\d\[])/g)) {
		const valueStart = match.index + match[0].length;
		let end;
		if (code[valueStart] === "[") {
			const closeIndex = findMatchingBracketEnd(code, valueStart);
			end = closeIndex === -1 ? code.length : closeIndex + 1;
		} else {
			const value = code.slice(valueStart).match(/^(?:[-+]?(?:\d+(?:\.\d*)?|\.\d+)|[-+]?#(?:\d+|[A-Za-z_][A-Za-z0-9_]*))/);
			if (!value) continue;
			end = valueStart + value[0].length;
		}
		ranges.push({ start: match.index, end: end - 1 });
	}
	return ranges;
}

// `addressLetters` are given where the text can hold words: the ones that get
// decimals.
function formatNumbersInsideExpression(expression, decimalPlaces, addMissingDecimal, addressLetters) {
	const numberRegex = /(^|[^#A-Za-z0-9_.])([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)(?![.\dA-Za-z_])/g;

	return expression.replace(numberRegex, (fullMatch, prefix, numberText, offset) => {
		if (/[eE]/.test(numberText)) {
			return fullMatch;
		}

		if (prefix && (prefix === "+" || prefix === "-") && /(?:\d+(?:\.\d*)?|\.\d+)[eE]$/.test(expression.slice(0, offset))) {
			return fullMatch;
		}

		// P 9010 is a word typed with a space, not a macro number.
		const address = addressLetters !== undefined && expression.slice(0, offset + prefix.length).match(/(?<![#A-Za-z_])([A-Za-z])\s+$/);
		if (address && !addressLetters.toUpperCase().includes(address[1].toUpperCase())) {
			return fullMatch;
		}

		return prefix + formatNumberLiteral(numberText, decimalPlaces, addMissingDecimal);
	});
}

function formatNumberLiteral(numberText, decimalPlaces, addMissingDecimal) {
	const hasDecimal = numberText.includes(".");

	if (!hasDecimal && !addMissingDecimal) {
		return numberText;
	}

	const normalizedNumberText = normalizeLeadingDecimal(numberText);
	const value = Number(normalizedNumberText);

	if (!Number.isFinite(value)) {
		return numberText;
	}

	const sign = getNumberSign(normalizedNumberText, value);
	const unsignedNumberText = normalizedNumberText.replace(/^[-+]/, "");
	const [integerPart, decimalPart = ""] = unsignedNumberText.split(".");

	if (!hasDecimal) {
		return `${sign}${integerPart}.${"0".repeat(decimalPlaces)}`;
	}

	const paddedDecimalPart = decimalPart.padEnd(decimalPlaces, "0");

	return `${sign}${integerPart}.${paddedDecimalPart}`;
}

function normalizeLeadingDecimal(numberText) {
	return numberText.replace(/^([-+]?)\./, "$10.");
}

function getNumberSign(numberText, value) {
	if (numberText.startsWith("-") || Object.is(value, -0)) {
		return "-";
	}

	if (numberText.startsWith("+")) {
		return "+";
	}

	return "";
}

// Accept an old formatter's %; at the boundaries; it becomes a standalone %.
function isPercentDelimiter(line) {
	return /^\s*%\s*;?\s*$/.test(line);
}

function addPercentDelimiters(text) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	let first = 0;
	let last = lines.length - 1;
	while (first <= last && !lines[first].trim()) first++;
	while (last >= first && !lines[last].trim()) last--;
	if (first > last) return "";
	const program = lines.slice(first, last + 1);
	if (isPercentDelimiter(program[0])) program[0] = "%";
	else program.unshift("%");
	if (program.length > 1 && isPercentDelimiter(program[program.length - 1])) program[program.length - 1] = "%";
	else program.push("%");
	return program.join(newline);
}

function addSemicolonsBeforeComments(text) {
	if (!text) return text;
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	// The empty piece after a final newline is the end of the file, not a
	// blank block, so it keeps its newline instead of becoming a lone ";".
	const endsWithNewline = lines.length > 1 && lines[lines.length - 1] === "";
	const blocks = endsWithNewline ? lines.slice(0, -1) : lines;

	return blocks.map(addSemicolonToLine).join(newline) + (endsWithNewline ? newline : "");
}

function addSemicolonToLine(line) {
	if (line.trim() === "%") return line;

	if (!line.trim()) {
		return ";";
	}

	// Blank comments out in place: the block ends after its last code character,
	// which can follow a comment. An unclosed comment runs to the end.
	const characters = line.split("");
	const ranges = getCommentRanges(line);
	const afterLastComment = ranges.length ? ranges[ranges.length - 1].end + 1 : 0;
	const unclosed = line.indexOf("(", afterLastComment);
	if (unclosed !== -1) ranges.push({ start: unclosed, end: line.length - 1 });
	for (const range of ranges) characters.fill(" ", range.start, range.end + 1);
	const code = characters.join("").trimEnd();

	if ((!code || code.trim() === ";") && ranges.length) {
		const comments = line.slice(ranges[0].start);
		return code && code.length > ranges[0].start ? line : ";" + comments;
	}

	if (code.endsWith(";")) {
		return line;
	}

	return line.slice(0, code.length) + ";" + line.slice(code.length);
}

function indentLoopBlocks(text, leadingWhitespaceMode, softTabSize, options) {
	if (leadingWhitespaceMode === "normalize") {
		return indentLoopBlocksFromZero(text, softTabSize, options);
	}

	return indentLoopBlocksPreservingManualIndent(text, leadingWhitespaceMode, softTabSize, options);
}

function indentLoopBlocksFromZero(text, softTabSize, options) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const indentUnit = detectIndentUnit(text, softTabSize);
	let depth = 0;

	return text
		.split(/\r?\n/)
		.map(line => {
			const trimmedLine = line.trim();

			if (!trimmedLine) {
				return "";
			}

			const codeLine = stripLineComments(trimmedLine, options);

			if (startsWithLoopEnd(codeLine)) {
				depth = Math.max(0, depth - 1);
			}

			const indentedLine = indentUnit.repeat(depth) + trimmedLine;

			if (startsLoopBlock(codeLine)) {
				depth++;
			}

			return indentedLine;
		})
		.join(newline);
}

function indentLoopBlocksPreservingManualIndent(text, leadingWhitespaceMode, softTabSize, options) {
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const indentUnit = detectIndentUnit(text, softTabSize);
	const loopIndentStack = [];

	return text
		.split(/\r?\n/)
		.map(line => {
			const leadingWhitespace = getLeadingWhitespace(line);
			const trimmedLine = line.trim();

			if (!trimmedLine) {
				return "";
			}

			const codeLine = stripLineComments(trimmedLine, options);
			let nextLeadingWhitespace = formatLeadingWhitespace(leadingWhitespace, leadingWhitespaceMode, softTabSize);

			if (startsWithLoopEnd(codeLine)) {
				nextLeadingWhitespace = loopIndentStack.pop() ?? nextLeadingWhitespace;
			} else if (loopIndentStack.length > 0) {
				nextLeadingWhitespace = loopIndentStack[loopIndentStack.length - 1] + indentUnit;
			}

			if (startsLoopBlock(codeLine)) {
				loopIndentStack.push(nextLeadingWhitespace);
			}

			return nextLeadingWhitespace + trimmedLine;
		})
		.join(newline);
}

function detectIndentUnit(text, softTabSize) {
	for (const line of text.split(/\r?\n/)) {
		const match = line.match(/^([ \t]+)/);

		if (!match) {
			continue;
		}

		if (match[1].includes("\t")) {
			return "\t";
		}

		return " ".repeat(Math.min(match[1].length, softTabSize));
	}

	return " ".repeat(softTabSize);
}

function getLeadingWhitespace(line) {
	const match = line.match(/^[ \t]*/);

	return match ? match[0] : "";
}

function formatLeadingWhitespace(leadingWhitespace, leadingWhitespaceMode, softTabSize) {
	if (leadingWhitespaceMode === "normalize") {
		return "";
	}

	if (leadingWhitespaceMode === "preserve") {
		return leadingWhitespace;
	}

	return preserveIndentUnits(leadingWhitespace, softTabSize);
}

function preserveIndentUnits(leadingWhitespace, softTabSize) {
	let result = "";
	let pendingSpaces = 0;

	for (const character of leadingWhitespace) {
		if (character === "\t") {
			result += " ".repeat(Math.floor(pendingSpaces / softTabSize) * softTabSize);
			pendingSpaces = 0;
			result += character;
			continue;
		}

		pendingSpaces++;
	}

	result += " ".repeat(Math.floor(pendingSpaces / softTabSize) * softTabSize);

	return result;
}

function normalizeLeadingWhitespaceMode(value) {
	if (value === "normalize" || value === "preserve" || value === "preserveTabs") {
		return value;
	}

	return "preserveTabs";
}

function normalizeSoftTabSize(value) {
	const number = Number(value);

	if (!Number.isFinite(number)) {
		return 4;
	}

	return Math.max(1, Math.min(16, Math.round(number)));
}

function stripLineComments(line, options) {
	const semicolonComment = options && options.semicolonMode === "comment";
	let result = "";
	let insideComment = false;
	let insideAngleBrackets = false;

	for (let i = 0; i < line.length; i++) {
		const character = line[i];

		if (semicolonComment && character === ";" && !insideComment && !insideAngleBrackets) {
			break;
		}

		if (character === "<" && !insideComment) {
			insideAngleBrackets = true;
			continue;
		}

		if (character === ">" && insideAngleBrackets) {
			insideAngleBrackets = false;
			continue;
		}

		if (insideAngleBrackets) {
			continue;
		}

		if (character === "(" && !insideComment) {
			insideComment = true;
			continue;
		}

		if (character === ")" && insideComment) {
			insideComment = false;
			continue;
		}

		if (!insideComment) {
			result += character;
		}
	}

	return result.trim();
}

function startsLoopBlock(codeLine) {
	if (/^(?:(?:\/[1-9]?|N\d+)\s*)*DO\d+\b/i.test(codeLine)) return true;
	const whileRegex = /\bWHILE\s*\[/gi;
	let match;

	while ((match = whileRegex.exec(codeLine)) !== null) {
		const openIndex = match.index + match[0].length - 1;
		const closeIndex = findMatchingBracketEnd(codeLine, openIndex);
		if (closeIndex !== -1 && /^\s*DO\d+\b/i.test(codeLine.slice(closeIndex + 1))) {
			return true;
		}
	}

	return false;
}

function startsWithLoopEnd(codeLine) {
	return /^(?:(?:\/[1-9]?|N\d+)\s*)*END\d+\b/i.test(codeLine);
}

function findMatchingBracketEnd(text, openIndex) {
	if (text[openIndex] !== "[") {
		return -1;
	}

	let depth = 0;
	for (let index = openIndex; index < text.length; index++) {
		if (text[index] === "[") {
			depth++;
		} else if (text[index] === "]" && --depth === 0) {
			return index;
		}
	}

	return -1;
}

function splitLineByProtectedRanges(line, ranges) {
	if (!ranges.length) {
		return [{ text: line, protected: false }];
	}

	const sortedRanges = mergeProtectedRanges(ranges);
	const segments = [];
	let cursor = 0;

	for (const range of sortedRanges) {
		if (range.start > cursor) {
			segments.push({
				text: line.slice(cursor, range.start),
				protected: false
			});
		}

		segments.push({
			text: line.slice(range.start, range.end + 1),
			protected: true
		});

		cursor = range.end + 1;
	}

	if (cursor < line.length) {
		segments.push({
			text: line.slice(cursor),
			protected: false
		});
	}

	return segments;
}

function mergeProtectedRanges(ranges) {
	const sortedRanges = [...ranges]
		.sort((a, b) => a.start - b.start || b.end - a.end);
	const mergedRanges = [];

	for (const range of sortedRanges) {
		const previousRange = mergedRanges[mergedRanges.length - 1];

		if (previousRange && range.start <= previousRange.end + 1) {
			previousRange.end = Math.max(previousRange.end, range.end);
			continue;
		}

		mergedRanges.push({
			start: range.start,
			end: range.end
		});
	}

	return mergedRanges;
}

function clampNumber(value, min, max) {
	const number = Number(value);

	if (!Number.isFinite(number)) {
		return min;
	}

	return Math.max(min, Math.min(max, number));
}

function escapeForCharClass(text) {
	return String(text).replace(/[-\\\]^]/g, "\\$&");
}

module.exports = {
	registerFormatter,
	getFormattingOptions,
	formatDocumentText,
	makeFormatEdits,
	addSemicolonToLine
};
