// Role: Ctrl+Click a call (M98, M97, G65, G66, G66.1) to go to the program or N
// block it calls. Reading calls and finding programs belongs to ../MetaSubprograms.js.
const vscode = require("vscode");
const { findCallAt } = require("../MetaSubprograms");

function registerKaijuSenseCalls(context) {
	context.subscriptions.push(
		vscode.languages.registerDefinitionProvider({ language: "gcode", scheme: "*" }, { provideDefinition: provideCallDefinition })
	);
}

function provideCallDefinition(document, position) {
	const call = findCallAt(document, position.line, position.character);
	if (!call) return undefined;
	const start = new vscode.Position(call.lineNumber, 0);
	return [{
		originSelectionRange: new vscode.Range(position.line, call.start, position.line, call.end),
		targetUri: call.uri ? vscode.Uri.parse(call.uri) : document.uri,
		targetRange: new vscode.Range(start, start)
	}];
}

module.exports = {
	registerKaijuSenseCalls,
	provideCallDefinition
};
