// Role: give VS Code the program's tools and N codes as document symbols, which
// fill Outline and Ctrl+Shift+O. With the sticky setting on, VS Code pins them
// too. The sections themselves come from ../MetaProgramSections.js.
const vscode = require("vscode");
const { getProgramSections } = require("../MetaProgramSections");
const { areStickySectionsEnabled } = require("./options");

const SETTING = "kaijuNC.sense.stickySections.enabled";
const OUTLINE_MODEL = "outlineModel";

function registerKaijuSenseStickySections(context) {
	context.subscriptions.push(
		vscode.languages.registerDocumentSymbolProvider({ language: "gcode", scheme: "*" }, { provideDocumentSymbols }, { label: "KAIJU" }),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(SETTING)) updatePinnedLines();
		})
	);
	if (areStickySectionsEnabled()) updatePinnedLines();
}

// VS Code pins whatever is in the outline, unless told to take the lines from
// somewhere else. package.json tells it to for G-code, so nothing changes in the
// editor until this setting is on. It is written where the KAIJU setting is.
async function updatePinnedLines() {
	const target = vscode.workspace.getConfiguration().inspect(SETTING)?.workspaceValue === undefined
		? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace;
	const config = vscode.workspace.getConfiguration("editor.stickyScroll", { languageId: "gcode" });
	const values = config.inspect("defaultModel");
	const current = target === vscode.ConfigurationTarget.Global ? values?.globalLanguageValue : values?.workspaceLanguageValue;
	const wanted = areStickySectionsEnabled() ? OUTLINE_MODEL : undefined;
	// Another choice of the user's own is left alone when this is switched off.
	if (current === wanted || !wanted && current !== OUTLINE_MODEL) return;
	try {
		await config.update("defaultModel", wanted, target, true);
	} catch (error) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU couldn't change which lines VS Code pins: {0}", error.message));
	}
}

function provideDocumentSymbols(document) {
	const { sections, toolGroups } = getProgramSections(document);
	const symbols = [];
	const groups = toolGroups.map(group => {
		const symbol = makeSymbol(document, {
			name: group.tool,
			detail: group.comment,
			kind: vscode.SymbolKind.Module,
			lineNumber: group.lineNumber,
			startLine: group.lineNumber,
			endLine: group.endLine
		});
		symbols.push(symbol);
		return { ...group, symbol };
	});
	let next = 0;
	let current;
	for (const section of sections) {
		while (next < groups.length && groups[next].startLine <= section.lineNumber) current = groups[next++];
		// A tool group ends with its program.
		if (current && section.lineNumber > current.endLine) current = undefined;
		const symbol = makeSymbol(document, {
			name: section.text,
			detail: section.comment,
			kind: vscode.SymbolKind.Key,
			lineNumber: section.lineNumber,
			startLine: section.lineNumber,
			// A tool change without an N line ends the section there.
			endLine: Math.min(section.endLine, current ? current.endLine : next < groups.length ? groups[next].startLine - 1 : section.endLine)
		});
		(current ? current.symbol.children : symbols).push(symbol);
	}
	return symbols.sort((left, right) => left.range.start.line - right.range.start.line);
}

function makeSymbol(document, { name, detail, kind, lineNumber, startLine, endLine }) {
	const wholeLine = line => new vscode.Range(line, 0, line, document.lineAt(line).text.length);
	const last = Math.max(endLine, startLine);
	return new vscode.DocumentSymbol(name, detail, kind, new vscode.Range(startLine, 0, last, document.lineAt(last).text.length), wholeLine(lineNumber));
}

module.exports = { registerKaijuSenseStickySections, provideDocumentSymbols };
