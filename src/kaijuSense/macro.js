// Role: provide KAIJU Sense macro hovers. Keep alias toggling in ../kaijuAlias.js
// and macro parsing/evaluation in ../MetaMacroEngine.js.
const vscode = require("vscode");
const {
	getCommentRanges,
	isInsideRange
} = require("../MetaTextRanges");
const {
	buildAliasEntries,
	buildMacroAliasMap,
	evaluateNumericExpression,
	normalizeMacro,
	resolveMacroAlias,
	setMacroValue
} = require("../MetaMacroEngine");
const {
	getExecutionTrace,
	getMacroHistory
} = require("../MetaExecutionTrace");
const { createHoverCard, escapeHtml, getHoverStyle } = require("./hoverCard");
const { areHoverValuesColored } = require("./options");

function registerKaijuSenseMacro(context) {
	context.subscriptions.push(
		vscode.languages.registerDefinitionProvider({ language: "gcode", scheme: "*" }, {
			provideDefinition(document, position) {
				return provideMacroDefinition(document, position);
			}
		}),
		vscode.languages.registerHoverProvider({ language: "gcode", scheme: "*" }, {
			provideHover(document, position) {
				return provideMacroHover(document, position);
			}
		})
	);
}

function provideMacroDefinition(document, position) {
	if (document.languageId !== "gcode") {
		return undefined;
	}

	const macro = getMacroAtPosition(document, position);
	if (!macro) {
		return undefined;
	}

	const aliases = buildMacroAliasMap(document);
	const definitions = buildMacroDefinitionTable(document, aliases);
	const resolvedMacro = resolveMacroAlias(macro, aliases);
	const definition = definitions.get(normalizeMacro(macro)) || definitions.get(resolvedMacro);
	if (!definition || !Number.isInteger(definition.identityLineNumber)) {
		return undefined;
	}

	const sourceLine = document.lineAt(definition.identityLineNumber).text;
	const sourceMacro = definition.identityMacro || normalizeMacro(macro);
	const character = Math.max(0, sourceLine.toUpperCase().indexOf(sourceMacro.toUpperCase()));
	const range = new vscode.Range(
		definition.identityLineNumber,
		character,
		definition.identityLineNumber,
		character + sourceMacro.length
	);
	return new vscode.Location(document.uri, range);
}

function provideMacroHover(document, position) {
	if (document.languageId !== "gcode") {
		return undefined;
	}

	const hoveredMacro = getMacroAtPosition(document, position);

	if (!hoveredMacro) {
		return undefined;
	}

	const macroAliases = buildMacroAliasMap(document);
	const macroDefinitions = buildMacroDefinitionTable(document, macroAliases);
	const resolvedMacro = resolveMacroAlias(hoveredMacro, macroAliases);
	const definition = macroDefinitions.get(normalizeMacro(hoveredMacro)) || macroDefinitions.get(resolvedMacro);

	const card = createHoverCard(getHoverStyle(areHoverValuesColored(document)));
	const badge = card.badge(hoveredMacro, "macro");

	if (!definition) {
		card.header(badge).warnings(["No definition found above or in document."]);
		return new vscode.Hover(card.markdown());
	}

	const resolvedNumber = resolvedMacro !== normalizeMacro(hoveredMacro) ? resolvedMacro : "";
	card.header(badge, { title: definition.name, subtitle: resolvedNumber });
	card.rule();
	addMacroValues(card, getMacroReading(document, position.line, hoveredMacro, macroAliases, definition.numericValue));
	card.rule();
	card.facts([{ icon: "symbol-variable", label: "Source", value: escapeHtml(definition.identityLabel) }]);
	if (definition.identityLineText.trim()) card.code(definition.identityLineText);

	return new vscode.Hover(card.markdown());
}

// The macro's values where it is hovered: { history }, or { value, reason } when
// Trace has none.
function getMacroReading(document, lineNumber, macro, macroAliases, staticValue) {
	const trace = getExecutionTrace(document);
	const history = trace && getMacroHistory(trace, lineNumber, macro, macroAliases);
	return history ? { history } : { value: staticValue, reason: trace ? "No executed value" : "Trace running" };
}

function addMacroValues(card, { history, value, reason }) {
	const bigNumber = number => `<b>${card.number(formatMacroNumber(number))}</b>`;

	if (!history) {
		const note = card.paint(escapeHtml(reason), "info");
		card.facts([{ icon: "symbol-numeric", label: "Resolved", value: Number.isFinite(value) ? `${bigNumber(value)}&nbsp;&nbsp;${note}` : note }]);
		return;
	}
	if (history.count === 1) {
		card.facts([{ icon: "symbol-numeric", label: "Resolved", value: (history.values || history.first).map(bigNumber).join(" ") }]);
		return;
	}
	const values = history.values
		? makeHistoryChips(card, history.values)
		: [...makeHistoryChips(card, history.first), card.dim("…"), ...makeHistoryChips(card, history.last)];
	card.facts([{ icon: "history", label: "Trace occurrences", value: `<b>${card.number(String(history.count))}</b>` }]);
	card.line(values.join(" "));
}

// As in Macro Hunter: green went up from the occurrence before, red went down.
function makeHistoryChips(card, values) {
	return values.map((value, index) => {
		const previous = values[index - 1];
		return card.chip(formatMacroNumber(value), value > previous ? "increased" : value < previous ? "decreased" : undefined);
	});
}

function getMacroAtPosition(document, position) {
	const line = document.lineAt(position.line).text;
	const commentRanges = getCommentRanges(line);

	if (isInsideRange(position.character, commentRanges)) {
		return undefined;
	}

	const macroRegex = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/g;

	let match;
	while ((match = macroRegex.exec(line)) !== null) {
		const start = match.index;
		const end = start + match[0].length;

		if (position.character >= start && position.character <= end) {
			return match[0];
		}
	}

	return undefined;
}

function buildMacroDefinitionTable(document, macroAliases) {
	const definitions = new Map();
	const macroValues = new Map();

	for (const entry of buildAliasEntries(document)) {
		const normalizedMacro = normalizeMacro(entry.macro);
		const resolvedMacro = resolveMacroAlias(normalizedMacro, macroAliases);
		const lineNumber = entry.sourceLine;
		const lineText = lineNumber >= 0 && lineNumber < document.lineCount
			? document.lineAt(lineNumber).text
			: "";
		const definition = {
			value: "",
			numericValue: NaN,
			name: entry.phrase || entry.comment || entry.alias,
			alias: entry.alias,
			definedLabel: lineNumber >= 0 ? `Line ${lineNumber + 1}` : "Alias comment",
			lineNumber,
			lineText,
			identityLabel: lineNumber >= 0 ? `Line ${lineNumber + 1}` : "Alias comment",
			identityLineText: lineText,
			identityLineNumber: lineNumber,
			identityMacro: normalizedMacro,
			aliasOnly: true
		};

		if (!definitions.has(normalizedMacro)) {
			definitions.set(normalizedMacro, definition);
		}

		if (!definitions.has(resolvedMacro)) {
			definitions.set(resolvedMacro, definition);
		}
	}

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		const commentRanges = getCommentRanges(line);
		const assignmentRegex = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)\s*=\s*/g;

		let match;
		while ((match = assignmentRegex.exec(line)) !== null) {
			const macro = match[0].match(/#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/)[0];
			const normalizedMacro = normalizeMacro(macro);
			const resolvedMacro = resolveMacroAlias(normalizedMacro, macroAliases);

			if (isInsideRange(match.index, commentRanges)) {
				continue;
			}

			const valueStart = match.index + match[0].length;
			const value = extractValueAfterEquals(line, valueStart);
			const numericValue = evaluateNumericExpression(value, macroValues, macroAliases);
			const previousDefinition = definitions.get(normalizedMacro) || definitions.get(resolvedMacro);
			const name = previousDefinition && previousDefinition.name
				? previousDefinition.name
				: extractFirstComment(line);
			const blockNumber = extractBlockNumber(line);

			const definedLabel = blockNumber
				? blockNumber
				: `Line ${lineNumber + 1}`;

			const definition = {
				value,
				numericValue,
				name,
				alias: previousDefinition && previousDefinition.alias ? previousDefinition.alias : "",
				definedLabel,
				lineNumber,
				lineText: line,
				identityLabel: previousDefinition && previousDefinition.identityLabel
					? previousDefinition.identityLabel
					: definedLabel,
				identityLineText: previousDefinition && previousDefinition.identityLineText
					? previousDefinition.identityLineText
					: line,
				identityLineNumber: previousDefinition && Number.isInteger(previousDefinition.identityLineNumber)
					? previousDefinition.identityLineNumber
					: lineNumber,
				identityMacro: previousDefinition && previousDefinition.identityMacro
					? previousDefinition.identityMacro
					: normalizedMacro,
				aliasOnly: false
			};

			if (!definitions.has(normalizedMacro) || definitions.get(normalizedMacro).aliasOnly) {
				definitions.set(normalizedMacro, definition);
			}

			if (!definitions.has(resolvedMacro) || definitions.get(resolvedMacro).aliasOnly) {
				definitions.set(resolvedMacro, definition);
			}

			setMacroValue(macroValues, normalizedMacro, numericValue, macroAliases);
		}
	}

	return definitions;
}

function extractValueAfterEquals(line, valueStart) {
	let valueEnd = line.length;

	const commentStart = line.indexOf("(", valueStart);
	if (commentStart !== -1) {
		valueEnd = commentStart;
	}

	return line.slice(valueStart, valueEnd).trim();
}

function extractFirstComment(line) {
	const match = line.match(/\(([^)]*)\)/);

	if (!match) {
		return "";
	}

	return match[1].trim();
}

function extractBlockNumber(line) {
	const match = line.match(/\b[Nn]\d+\b/);

	if (!match) {
		return "";
	}

	return match[0].toUpperCase();
}

function formatMacroNumber(value) {
	if (Number.isInteger(value)) {
		return String(value);
	}

	return String(Number(value.toFixed(6)));
}

module.exports = {
	registerKaijuSenseMacro,
	provideMacroDefinition
};
