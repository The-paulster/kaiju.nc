// Role: implement KAIJU Alias commands and editor toggling. Keep shared macro
// alias parsing and expression evaluation in MetaMacroEngine.js.
const vscode = require("vscode");
const { buildAliasEntries, findNamingComments, makeMacroRegex } = require("../MetaMacroEngine");
const { getSemicolonMode } = require("../MetaMachineMode");
const {
	findBlockSemicolon,
	getCommentRanges,
	getAngleBracketRanges,
	isInsideRange
} = require("../MetaTextRanges");
const { getAliasOptions } = require("./options");

function registerKaijuAlias(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand("kaijuNC.aliasMacros", async () => {
			await runMacroAliasCommand();
		})
	);
}

async function runMacroAliasCommand() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before using aliases."));
		return;
	}

	const entries = buildAliasEntries(editor.document);
	const aliasedEntries = entries.filter(entry => entry.alias);

	if (!entries.length) {
		vscode.window.showInformationMessage(vscode.l10n.t("KAIJU.NC: No macro variables found before the first G/M block."));
		return;
	}

	const conflictMessage = describeAliasConflicts(entries);

	if (conflictMessage) {
		vscode.window.showWarningMessage(conflictMessage);
	}

	if (!aliasedEntries.length) {
		if (conflictMessage) return;
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU.NC: No alias comments found before the first G/M block."));
		return;
	}

	await toggleAliases(editor, aliasedEntries, getAliasOptions(editor.document));
}

// Macros whose header comments make the same name, with their declarations.
function describeAliasConflicts(entries) {
	const conflicts = new Map();

	for (const entry of entries.filter(candidate => candidate.conflictingAlias)) {
		const declarations = conflicts.get(entry.conflictingAlias) || [];
		declarations.push(vscode.l10n.t("{0} ({1}, line {2})", entry.macro, entry.phrase, entry.sourceLine + 1));
		conflicts.set(entry.conflictingAlias, declarations);
	}

	if (!conflicts.size) {
		return "";
	}

	const details = [...conflicts].map(([alias, declarations]) => {
		const macros = declarations.reduce((list, declaration) => vscode.l10n.t("{0} and {1}", list, declaration));
		return vscode.l10n.t("{0} share #{1}", macros, alias);
	});
	const conflictList = details.reduce((list, detail) => vscode.l10n.t("{0}; {1}", list, detail));
	return vscode.l10n.t("KAIJU.NC: {0}. They keep their numbers: give each its own name to alias them.", conflictList);
}

async function toggleAliases(editor, entries, options = {}) {
	const aliasOptions = {
		caseSensitive: false,
		...options
	};
	const shouldConvertToNumbers = documentHasAliases(editor.document, entries, aliasOptions);
	const replacements = entries.map(entry => {
		const aliasMacro = `#${entry.alias}`;

		return shouldConvertToNumbers
			? { from: aliasMacro, to: entry.macro }
			: { from: entry.macro, to: aliasMacro };
	});
	// Names and copied defaults are read from the numbers in these comments. Turning
	// names back into numbers still includes them.
	const keptComments = shouldConvertToNumbers ? new Map() : findNamingComments(editor.document);
	const changed = await replaceAliases(editor, replacements, entries, keptComments, aliasOptions);

	if (!changed) {
		vscode.window.showInformationMessage(shouldConvertToNumbers
			? vscode.l10n.t("KAIJU.NC: No aliases found to toggle.")
			: vscode.l10n.t("KAIJU.NC: No numeric macros found to toggle."));
		return;
	}

	vscode.window.showInformationMessage(
		shouldConvertToNumbers
			? vscode.l10n.t("KAIJU.NC: Toggled aliases back to numbers.")
			: vscode.l10n.t("KAIJU.NC: Toggled numbers to aliases.") + describeKeptNumbers(editor.document, entries, aliasOptions)
	);
}

// A name can't be written against the next word, so those numbers stay.
function describeKeptNumbers(document, entries, options) {
	const { numericOccurrences } = findAliasModeOccurrences(document, entries, options);
	if (!numericOccurrences.length) return "";
	const lines = [...new Set(numericOccurrences.map(occurrence => occurrence.lineNumber + 1))];
	const shownLines = `${lines.slice(0, 5).join(", ")}${lines.length > 5 ? " …" : ""}`;
	return numericOccurrences.length === 1
		? vscode.l10n.t(" 1 kept its number, with no space before the next letter: line {0}. Reconstructor adds the spaces.", shownLines)
		: vscode.l10n.t(" {0} kept their numbers, with no space before the next letter: line {1}. Reconstructor adds the spaces.", numericOccurrences.length, shownLines);
}

function documentHasAliases(document, entries, options) {
	return findAliasModeOccurrences(document, entries, options).aliasOccurrences.length > 0;
}

function getAliasModeState(document, options = {}) {
	const entries = buildAliasEntries(document).filter(entry => entry.alias);
	const occurrences = findAliasModeOccurrences(document, entries, options);
	const hasAliases = occurrences.aliasOccurrences.length > 0;
	const hasNumericMacros = occurrences.numericOccurrences.length > 0;
	const mode = hasAliases && hasNumericMacros
		? "mixed"
		: hasAliases
			? "on"
			: "off";

	return {
		mode,
		hasAliasDefinitions: entries.length > 0,
		aliasOccurrences: occurrences.aliasOccurrences,
		numericOccurrences: occurrences.numericOccurrences
	};
}

function getUndefinedAliasOccurrences(document, options = {}) {
	const entries = buildAliasEntries(document).filter(entry => entry.alias);
	const definedAliases = new Set(entries.map(entry => normalizeAliasToken(`#${entry.alias}`, options)));
	const occurrences = [];
	const semicolonComments = getSemicolonMode(document) === "comment";
	const namedMacroRegex = /#[A-Za-z_][A-Za-z0-9_]*/g;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		if (!line.includes("#")) continue;
		const protectedRanges = getProtectedRanges(line, semicolonComments);
		let match;

		while ((match = namedMacroRegex.exec(line)) !== null) {
			if (isInsideRange(match.index, protectedRanges)) {
				continue;
			}

			if (definedAliases.has(normalizeAliasToken(match[0], options))) {
				continue;
			}

			occurrences.push({
				lineNumber,
				start: match.index,
				end: match.index + match[0].length,
				text: match[0]
			});
		}
	}

	return occurrences;
}

function findAliasModeOccurrences(document, entries, options) {
	const aliasOccurrences = [];
	const numericOccurrences = [];
	const targets = new Map();

	for (const entry of entries) {
		targets.set(normalizeAliasToken(`#${entry.alias}`, options), { entry, occurrences: aliasOccurrences });
		targets.set(entry.macro, { entry, occurrences: numericOccurrences });
	}

	if (!targets.size) return { aliasOccurrences, numericOccurrences };
	const semicolonComments = getSemicolonMode(document) === "comment";

	// Runs on every edit: each line is read once, however many names there are.
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		if (!line.includes("#")) continue;
		let protectedRanges;

		// A number ends at the next letter: #100Y#101 has two.
		for (const match of line.matchAll(/#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/g)) {
			const target = targets.get(normalizeAliasToken(match[0], options));
			if (!target || target.entry.sourceLine === lineNumber) continue;
			protectedRanges = protectedRanges || getProtectedRanges(line, semicolonComments);
			if (isInsideRange(match.index, protectedRanges)) continue;

			target.occurrences.push({
				lineNumber,
				start: match.index,
				end: match.index + match[0].length,
				text: match[0],
				macro: target.entry.macro,
				alias: `#${target.entry.alias}`
			});
		}
	}

	return { aliasOccurrences, numericOccurrences };
}

function getProtectedRanges(line, semicolonComments) {
	const semicolon = semicolonComments ? findBlockSemicolon(line) : -1;
	return [
		...getCommentRanges(line),
		...getAngleBracketRanges(line),
		...(semicolon === -1 ? [] : [{ start: semicolon, end: line.length }])
	];
}

function normalizeAliasToken(alias, options = {}) {
	return options.caseSensitive ? String(alias) : String(alias).toUpperCase();
}

async function replaceAliases(editor, replacements, entries, keptComments, options) {
	const document = editor.document;
	const sourceMacrosByLine = buildSourceMacrosByLine(entries);
	const nextLines = [];
	let changed = false;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		let line = document.lineAt(lineNumber).text;
		const protectedLine = protectSourceText(line, keptComments.get(lineNumber) || [], sourceMacrosByLine.get(lineNumber) || [], options);

		for (const replacement of replacements) {
			const replaceRegex = makeMacroRegex(replacement.from, options);
			const replacedLine = protectedLine.text.replace(replaceRegex, replacement.to);

			if (replacedLine !== protectedLine.text) {
				changed = true;
				protectedLine.text = replacedLine;
			}
		}

		nextLines.push(restoreSourceText(protectedLine.text, protectedLine.tokens));
	}

	if (!changed) {
		return false;
	}

	const originalText = document.getText();
	const newline = originalText.includes("\r\n") ? "\r\n" : "\n";
	const fullRange = new vscode.Range(
		document.positionAt(0),
		document.positionAt(originalText.length)
	);

	await editor.edit(editBuilder => {
		editBuilder.replace(fullRange, nextLines.join(newline));
	});

	return true;
}

function buildSourceMacrosByLine(entries) {
	const sourceMacrosByLine = new Map();

	for (const entry of entries) {
		if (entry.sourceLine === -1) {
			continue;
		}

		const macros = sourceMacrosByLine.get(entry.sourceLine) || [];
		macros.push(entry.macro);
		sourceMacrosByLine.set(entry.sourceLine, macros);
	}

	return sourceMacrosByLine;
}

function protectSourceText(line, comments, macros, options) {
	const tokens = [];
	let text = line;

	for (const range of [...comments].reverse()) {
		const token = `__KAIJU_ALIAS_SOURCE_${tokens.length}__`;
		tokens.push({ token, source: line.slice(range.start, range.end + 1) });
		text = text.slice(0, range.start) + token + text.slice(range.end + 1);
	}

	for (const macro of macros) {
		const token = `__KAIJU_ALIAS_SOURCE_${tokens.length}__`;
		const protectedText = text.replace(makeMacroRegex(macro, options), token);

		if (protectedText !== text) {
			tokens.push({ token, source: macro });
			text = protectedText;
		}
	}

	return { text, tokens };
}

function restoreSourceText(text, tokens) {
	return tokens.reduce((result, item) => {
		return result.split(item.token).join(item.source);
	}, text);
}

module.exports = {
	registerKaijuAlias,
	describeAliasConflicts,
	documentHasAliases,
	getAliasModeState,
	getUndefinedAliasOccurrences,
	toggleAliases
};
