// Role: give VS Code the program's tools and N codes as document symbols, which
// pins them in Sticky Scroll and lists them in Outline and Ctrl+Shift+O. The
// sections themselves come from ../MetaProgramSections.js.
const vscode = require("vscode");
const { getProgramSections } = require("../MetaProgramSections");
const { areStickySectionsEnabled } = require("./options");

const SETTING = "kaijuNC.sense.stickySections.enabled";

function registerKaijuSenseStickySections(context) {
	let provider;
	// With no provider VS Code behaves exactly as it would without KAIJU.
	const update = () => {
		if (provider) provider.dispose();
		provider = areStickySectionsEnabled()
			? vscode.languages.registerDocumentSymbolProvider({ language: "gcode", scheme: "*" }, { provideDocumentSymbols }, { label: "KAIJU" })
			: undefined;
	};
	update();
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(SETTING)) update();
		}),
		{ dispose: () => provider && provider.dispose() }
	);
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
