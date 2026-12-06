// Role: implement KAIJU Alias commands and editor toggling. Keep shared macro
// alias parsing and expression evaluation in MetaMacroEngine.js.
const vscode = require("vscode");
const { buildAliasEntries, makeMacroRegex } = require("../MetaMacroEngine");
const {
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
	const changed = await replaceAliases(editor, replacements, entries, aliasOptions);

	if (!changed) {
		vscode.window.showInformationMessage(shouldConvertToNumbers
			? vscode.l10n.t("KAIJU.NC: No aliases found to toggle.")
			: vscode.l10n.t("KAIJU.NC: No numeric macros found to toggle."));
		return;
	}

	vscode.window.showInformationMessage(
		shouldConvertToNumbers
			? vscode.l10n.t("KAIJU.NC: Toggled aliases back to numbers.")
			: vscode.l10n.t("KAIJU.NC: Toggled numbers to aliases.")
	);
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
	const namedMacroRegex = /#[A-Za-z_][A-Za-z0-9_]*/g;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		const protectedRanges = getProtectedRanges(line);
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

	for (const entry of entries) {
		const aliasRegex = makeMacroRegex(`#${entry.alias}`, options);
		const numericRegex = makeMacroRegex(entry.macro, options);

		for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
			if (lineNumber === entry.sourceLine) {
				continue;
			}

			const line = document.lineAt(lineNumber).text;
			const protectedRanges = getProtectedRanges(line);
			aliasOccurrences.push(...collectMacroOccurrences(line, lineNumber, aliasRegex, entry, protectedRanges));
			numericOccurrences.push(...collectMacroOccurrences(line, lineNumber, numericRegex, entry, protectedRanges));
		}
	}

	return { aliasOccurrences, numericOccurrences };
}

function collectMacroOccurrences(line, lineNumber, regex, entry, protectedRanges = []) {
	const occurrences = [];
	let match;

	regex.lastIndex = 0;

	while ((match = regex.exec(line)) !== null) {
		if (isInsideRange(match.index, protectedRanges)) {
			continue;
		}

		occurrences.push({
			lineNumber,
			start: match.index,
			end: match.index + match[0].length,
			text: match[0],
			macro: entry.macro,
			alias: `#${entry.alias}`
		});
	}

	return occurrences;
}

function getProtectedRanges(line) {
	return [
		...getCommentRanges(line),
		...getAngleBracketRanges(line)
	];
}

function normalizeAliasToken(alias, options = {}) {
	return options.caseSensitive ? String(alias) : String(alias).toUpperCase();
}

async function replaceAliases(editor, replacements, entries, options) {
	const document = editor.document;
	const sourceMacrosByLine = buildSourceMacrosByLine(entries);
	const nextLines = [];
	let changed = false;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		let line = document.lineAt(lineNumber).text;
		const protectedLine = protectSourceMacros(line, sourceMacrosByLine.get(lineNumber) || [], options);

		for (const replacement of replacements) {
			const replaceRegex = makeMacroRegex(replacement.from, options);
			const replacedLine = protectedLine.text.replace(replaceRegex, replacement.to);

			if (replacedLine !== protectedLine.text) {
				changed = true;
				protectedLine.text = replacedLine;
			}
		}

		nextLines.push(restoreSourceMacros(protectedLine.text, protectedLine.tokens));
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

function protectSourceMacros(line, macros, options) {
	const tokens = [];
	let text = line;

	for (const macro of macros) {
		const token = `__KAIJU_ALIAS_SOURCE_${tokens.length}__`;
		const protectedText = text.replace(makeMacroRegex(macro, options), token);

		if (protectedText !== text) {
			tokens.push({ token, macro });
			text = protectedText;
		}
	}

	return { text, tokens };
}

function restoreSourceMacros(text, tokens) {
	return tokens.reduce((result, item) => {
		return result.replace(item.token, item.macro);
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
