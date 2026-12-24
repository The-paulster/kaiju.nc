// Role: provide KAIJU Sense macro hovers. Keep alias toggling in ../kaijuAlias.js
// and macro parsing/evaluation in ../MetaMacroEngine.js.
const vscode = require("vscode");
const {
	getCommentRanges,
	isInsideRange,
	maskSemicolonComment
} = require("../MetaTextRanges");
const { getSemicolonMode } = require("../MetaMachineMode");
const { maskProgramLines } = require("../MetaSubprograms");
const {
	buildAliasEntries,
	buildMacroAliasMap,
	evaluateNumericExpression,
	findMacroAssignments,
	applyMachineMacroRules,
	normalizeMacro,
	resolveMacroAlias,
	setMacroValue
} = require("../MetaMacroEngine");
const {
	getExecutionTrace,
	getMacroHistory
} = require("../MetaExecutionTrace");
const { advancePathWalk, getMacroValueAtLine } = require("../MetaMotionEngine");
const { createHoverCard, escapeHtml, getHoverStyle } = require("./hoverCard");
const { areHoverValuesColored, getSenseOptions, getSignedAngles } = require("./options");
const { getOccurrencePlace, getSenseExecution, readAfterWalk } = require("./occurrence");

const WALK_SLICE_MS = 12;
// Trace records every value a macro had on a line up to ten, or else this many
// at each end.
const RECORDED_AT_ENDS = 5;
const VALUES_IN_ROW = 5;

function registerKaijuSenseMacro(context) {
	context.subscriptions.push(
		vscode.languages.registerDefinitionProvider({ language: "gcode", scheme: "*" }, {
			provideDefinition(document, position) {
				return provideMacroDefinition(document, position);
			}
		}),
		vscode.languages.registerHoverProvider({ language: "gcode", scheme: "*" }, {
			provideHover(document, position, token) {
				return provideMacroHover(document, position, token);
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

function provideMacroHover(document, position, token) {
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

	const reading = getMacroReading(document, position, hoveredMacro, macroAliases, definition && definition.numericValue);
	// Without a definition the run can still know it: a call's argument, a system variable,
	// a computed address. One it only assumed is 0 doesn't count.
	if (!definition && (!reading.history || getExecutionTrace(document).assumptions.has(resolvedMacro))) {
		card.header(badge).warnings([vscode.l10n.t("No definition found above or in document.")]);
		return new vscode.Hover(card.markdown());
	}

	const resolvedNumber = resolvedMacro !== normalizeMacro(hoveredMacro) ? resolvedMacro : "";
	const render = reading => {
		card.header(badge, { title: definition && definition.name, subtitle: resolvedNumber, stepper: reading.stepper });
		card.rule();
		addMacroValues(card, reading);
		if (!definition) return new vscode.Hover(card.markdown());
		card.rule();
		card.facts([{ icon: "symbol-variable", label: vscode.l10n.t("Source"), value: escapeHtml(definition.identityLabel) }]);
		if (definition.identityLineText.trim()) card.code(definition.identityLineText);
		return new vscode.Hover(card.markdown());
	};

	// Each row's first value is compared with the one before it.
	const unread = reading.history ? getShownOccurrences(reading).flatMap(row => [row[0] - 1, ...row])
		.filter(index => index >= 0 && getRecordedValue(reading.history, index) === undefined) : [];
	if (!unread.length) return render(reading);
	return readMacroValues(document, position.line, resolvedMacro, unread, token)
		.then(walked => walked && render({ ...reading, walked }));
}

// The macro's values where it is hovered: { history, stepper }, or { value, reason }
// when Trace has none.
function getMacroReading(document, position, macro, macroAliases, staticValue) {
	const trace = getExecutionTrace(document);
	const history = trace && getMacroHistory(trace, position.line, macro, macroAliases);
	if (!history) return { value: staticValue, reason: trace ? vscode.l10n.t("No executed value") : vscode.l10n.t("Trace running") };
	const { occurrence = 0, count } = getSenseExecution(document, position.line);
	return {
		history,
		// An occurrence that left the macro without a value isn't in its history.
		numbered: count === history.count,
		stepper: { place: getOccurrencePlace(document, position.line, position.character), occurrence, count }
	};
}

function getRecordedValue(history, index) {
	if (history.values) return history.values[index];
	if (index < RECORDED_AT_ENDS) return history.first[index];
	const fromLast = index - (history.count - RECORDED_AT_ENDS);
	return fromLast === -1 ? history.beforeLast : history.last[fromLast];
}

// Occurrences to show, by row: all up to ten, or else those around the selected
// one and the last ones.
function getShownOccurrences({ history: { count }, numbered, stepper }) {
	const row = start => Array.from({ length: Math.min(VALUES_IN_ROW, count - start) }, (_, index) => start + index);
	if (count <= VALUES_IN_ROW) return [row(0)];
	if (count <= 2 * VALUES_IN_ROW) return [row(0), row(VALUES_IN_ROW)];
	const last = count - VALUES_IN_ROW;
	const selected = numbered ? stepper.occurrence : 0;
	const first = selected >= last ? 0 : Math.max(0, Math.min(selected - Math.floor(VALUES_IN_ROW / 2), last - VALUES_IN_ROW));
	return [row(first), row(last)];
}

// Values between the recorded ones, by occurrence.
async function readMacroValues(document, lineNumber, macro, occurrences, token) {
	const options = getSenseOptions(document);
	const values = new Map();
	for (const occurrence of occurrences) {
		const { execution } = getSenseExecution(document, lineNumber, occurrence);
		if (!execution) return undefined;
		const value = await readAfterWalk(document, token,
			() => advancePathWalk(document, options, "status", execution, WALK_SLICE_MS),
			() => getMacroValueAtLine(document, lineNumber, macro, options, execution));
		if (value === undefined) return undefined;
		values.set(occurrence, value);
	}
	return values;
}

function addMacroValues(card, reading) {
	const { history, value, reason, numbered, stepper, walked } = reading;
	const bigNumber = number => `<b>${card.number(formatMacroValue(number))}</b>`;

	if (!history) {
		const note = card.paint(escapeHtml(reason), "info");
		card.facts([{ icon: "pass", label: vscode.l10n.t("Resolved"), value: value === null || Number.isFinite(value) ? `${bigNumber(value)}&nbsp;&nbsp;${note}` : note }]);
		return;
	}
	const valueAt = index => walked && walked.has(index) ? walked.get(index) : getRecordedValue(history, index);
	if (history.count === 1 && !(stepper.count > 1)) {
		card.facts([{ icon: "pass", label: vscode.l10n.t("Resolved"), value: bigNumber(valueAt(0)) }]);
		return;
	}
	if (!numbered) {
		const count = card.number(String(history.count));
		const [open, close] = card.dimParts();
		const value = stepper.count
			? vscode.l10n.t("{0}&nbsp;{1}of {2} occurrences{3}", count, open, stepper.count, close)
			: vscode.l10n.t("{0}&nbsp;{1}occurrences{2}", count, open, close);
		card.facts([{ icon: "history", label: vscode.l10n.t("Resolved in"), value }]);
	}

	// Each occurrence's number is boxed with its value.
	const rows = getShownOccurrences(reading);
	const width = Math.max(...rows.flat().map(index => formatMacroValue(valueAt(index)).length));
	card.table([
		...(numbered ? [[card.label("pass", vscode.l10n.t("Resolved")), { html: bigNumber(valueAt(stepper.occurrence)), colspan: VALUES_IN_ROW }]] : []),
		...rows.map((indexes, row) => [
			...(numbered ? [`${card.label(row ? "blank" : "history", vscode.l10n.t("Occurrence"))}<br>${card.label("blank", vscode.l10n.t("Value"))}`] : []),
			...indexes.map(index => ({
				html: card.box([
					...(numbered ? [makeOccurrenceNumber(card, stepper, index)] : []),
					makeMacroValue(card, valueAt(index), valueAt(index - 1), width)
				]),
				align: "center"
			}))
		])
	]);
}

function makeOccurrenceNumber(card, { place, occurrence }, index) {
	const text = String(index + 1);
	return index === occurrence ? card.badge(text, "macro") : card.occurrenceLink(card.number(text), place, index, vscode.l10n.t("Occurrence {0}", text));
}

// As in Macro Hunter: green went up from the occurrence before, red went down.
function makeMacroValue(card, value, previous, width) {
	const color = value === null || previous === null ? undefined : value > previous ? "increased" : value < previous ? "decreased" : undefined;
	return card.number(formatMacroValue(value), color, width);
}

function formatMacroValue(value) {
	return Number.isFinite(value) ? formatMacroNumber(value) : value === null ? vscode.l10n.t("empty") : "—";
}

function getMacroAtPosition(document, position) {
	const text = document.lineAt(position.line).text;
	const line = getSemicolonMode(document) === "comment" ? maskSemicolonComment(text) : text;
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
	const macroValues = applyMachineMacroRules(new Map(), { signedAngles: getSignedAngles(document) });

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
			definedLabel: lineNumber >= 0 ? vscode.l10n.t("Line {0}", lineNumber + 1) : vscode.l10n.t("Alias comment"),
			lineNumber,
			lineText,
			identityLabel: lineNumber >= 0 ? vscode.l10n.t("Line {0}", lineNumber + 1) : vscode.l10n.t("Alias comment"),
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

	const semicolonComments = getSemicolonMode(document) === "comment";

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		const [codeLine] = maskProgramLines([line], semicolonComments);

		for (const { macro: normalizedMacro, value } of findMacroAssignments(codeLine)) {
			// Which macro an indirect one (#[...]) assigns depends on the run.
			if (normalizedMacro.startsWith("#[")) {
				continue;
			}

			const resolvedMacro = resolveMacroAlias(normalizedMacro, macroAliases);
			const numericValue = evaluateNumericExpression(value, macroValues, macroAliases);
			const previousDefinition = definitions.get(normalizedMacro) || definitions.get(resolvedMacro);
			const name = previousDefinition && previousDefinition.name
				? previousDefinition.name
				: extractFirstComment(line);
			const blockNumber = extractBlockNumber(line);

			const definedLabel = blockNumber
				? blockNumber
				: vscode.l10n.t("Line {0}", lineNumber + 1);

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
