// Shared static macro definition/reference inspection for reports and cautions.
const { getCommentRanges, getAngleBracketRanges, isInsideRange, maskSemicolonComment } = require("./MetaTextRanges");
const { buildAliasEntries, buildInitialMacroDefaults, parseMacroRanges, isMacroInRanges } = require("./MetaMacroEngine");
const { getSettingDefault } = require("./MetaSettingDefaults");
const { getCallSettings, readCall, findPrograms, maskProgramLines } = require("./MetaSubprograms");

const DEFAULT_IGNORED_MACROS = getSettingDefault("kaijuNC.orphanKiller.ignoredMacros");

function inspectOrphanMacros(document, options = {}) {
	const definitions = new Map();
	const references = new Map();
	const macroAliases = buildMacroAliasMap(document);
	// A header default says the program will have a value in the macro.
	const headerDefaults = buildInitialMacroDefaults(document);
	const callArguments = findCallArguments(document, options.semicolonComments);
	const ignoredMacros = options.ignoredMacros === undefined
		? DEFAULT_IGNORED_MACROS
		: options.ignoredMacros;
	const ignoredMacroRanges = parseMacroRanges(ignoredMacros);

	forEachMacroUse(document, macroAliases, ({ macro, lineNumber, token, isAssignment }) => {
		if (!isMacroInRanges(macro, ignoredMacroRanges)) addOccurrence(isAssignment ? definitions : references, macro, lineNumber, token);
	}, { semicolonComments: options.semicolonComments });
	// Trace and Vision read a skip move's (TOUCH [@#101]), though the control doesn't.
	for (let lineNumber = 0; options.getTouchRange && lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		const touch = line.includes("#") && options.getTouchRange(line);
		if (!touch) continue;
		for (const token of findMacroReferences(" ".repeat(touch.start) + line.slice(touch.start, touch.end), [], [])) {
			const macro = resolveMacroAlias(token.macro, macroAliases);
			if (!isMacroInRanges(macro, ignoredMacroRanges)) addOccurrence(references, macro, lineNumber, token);
		}
	}

	return {
		undefinedUses: [...references.keys()]
			// #0 is always empty; nothing sets it.
			.filter(macro => macro !== "#0" && !definitions.has(macro) && !macroAliases.has(macro) && !headerDefaults.has(macro) && !callArguments.has(macro))
			.sort(compareMacroNames)
			.map(macro => makeResultItem(macro, references.get(macro), macroAliases)),
		unusedDefinitions: [...definitions.keys()]
			.filter(macro => !references.has(macro))
			.sort(compareMacroNames)
			.map(macro => makeResultItem(macro, definitions.get(macro), macroAliases))
	};
}

// The macros written in the program, set or read, that a machine's list doesn't have.
// An indirect #[...] isn't known until the program runs. #0 is always empty.
function inspectUnlistedMacros(document, { ranges, semicolonComments = false }) {
	const macroAliases = buildMacroAliasMap(document);
	const uses = new Map();
	forEachMacroUse(document, macroAliases, ({ macro, lineNumber, token }) => {
		if (macro !== "#0" && isMacroInRanges(macro, ranges) === false) addOccurrence(uses, macro, lineNumber, token);
	}, { semicolonComments });
	return [...uses].map(([macro, occurrences]) => makeResultItem(macro, occurrences.sort((left, right) => left.line - right.line || left.start - right.start), macroAliases));
}

function forEachMacroUse(document, macroAliases, visit, { semicolonComments = false } = {}) {
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const text = document.lineAt(lineNumber).text;
		if (!text.includes("#")) continue;
		const line = semicolonComments ? maskSemicolonComment(text) : text;
		const protectedRanges = [
			...getCommentRanges(line),
			...getAngleBracketRanges(line)
		];
		const assignmentRanges = findAssignmentRanges(line, protectedRanges);
		for (const token of assignmentRanges) visit({ macro: resolveMacroAlias(token.macro, macroAliases), lineNumber, token, isAssignment: true });
		for (const token of findMacroReferences(line, protectedRanges, assignmentRanges)) visit({ macro: resolveMacroAlias(token.macro, macroAliases), lineNumber, token, isAssignment: false });
	}
}

// Local macros that macro calls (G65) to programs in this file give a value.
function findCallArguments(document, semicolonComments) {
	const found = new Set();
	const lines = Array.from({ length: document.lineCount }, (_, lineNumber) => document.lineAt(lineNumber).text);
	if (!lines.some(line => /G.*P\s*\d/i.test(line))) return found;
	const masked = maskProgramLines(lines, semicolonComments);
	const settings = getCallSettings(document);
	const programs = new Set(findPrograms(masked).map(program => program.number));
	for (const line of masked) {
		const call = readCall(line, settings);
		if (call && call.args && programs.has(Number(call.program))) for (const [macro] of call.args) found.add(macro);
	}
	return found;
}

function buildMacroAliasMap(document) {
	const macroAliases = new Map();

	for (const entry of buildAliasEntries(document)) {
		if (!entry.alias) {
			continue;
		}

		const numericMacro = normalizeMacro(entry.macro);
		const aliasMacro = normalizeMacro(`#${entry.alias}`);
		const aliasInfo = {
			macro: numericMacro,
			alias: aliasMacro,
			name: entry.phrase || entry.alias
		};

		macroAliases.set(aliasMacro, aliasInfo);
		macroAliases.set(numericMacro, aliasInfo);
	}

	return macroAliases;
}

function resolveMacroAlias(macro, macroAliases) {
	const normalizedMacro = normalizeMacro(macro);
	const aliasInfo = macroAliases.get(normalizedMacro);

	return aliasInfo ? aliasInfo.macro : normalizedMacro;
}

function makeResultItem(macro, occurrences, macroAliases) {
	const aliasInfo = macroAliases.get(macro);

	return {
		macro,
		name: aliasInfo ? aliasInfo.name : "",
		lines: [...new Set(occurrences.map(item => item.line + 1))],
		occurrences
	};
}

function findAssignmentRanges(line, protectedRanges) {
	const assignments = [];
	const assignmentRegex = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)\s*=/g;
	let match;

	while ((match = assignmentRegex.exec(line)) !== null) {
		if (isInsideRange(match.index, protectedRanges)) {
			continue;
		}

		const token = match[0].match(/#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/)[0];
		assignments.push({
			macro: normalizeMacro(token),
			start: match.index,
			tokenEnd: match.index + token.length,
			end: match.index + match[0].length
		});
	}

	return assignments;
}

function findMacroReferences(line, protectedRanges, assignmentRanges) {
	const references = [];
	const macroRegex = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/g;
	let match;

	while ((match = macroRegex.exec(line)) !== null) {
		if (isInsideRange(match.index, protectedRanges)) {
			continue;
		}

		if (isInsideAssignmentTarget(match.index, assignmentRanges)) {
			continue;
		}

		references.push({
			macro: normalizeMacro(match[0]),
			start: match.index,
			end: match.index + match[0].length
		});
	}

	return references;
}

function isInsideAssignmentTarget(index, assignmentRanges) {
	return assignmentRanges.some(range => index >= range.start && index < range.end);
}

function addOccurrence(map, macro, lineNumber, token) {
	if (!map.has(macro)) {
		map.set(macro, []);
	}

	map.get(macro).push({ line: lineNumber, start: token.start, end: token.tokenEnd === undefined ? token.end : token.tokenEnd });
}

function normalizeMacro(macro) {
	return macro.toUpperCase();
}

function compareMacroNames(left, right) {
	const leftNumber = Number(left.slice(1));
	const rightNumber = Number(right.slice(1));

	if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
		return leftNumber - rightNumber;
	}

	return left.localeCompare(right);
}

module.exports = { inspectOrphanMacros, inspectUnlistedMacros, DEFAULT_IGNORED_MACROS };
