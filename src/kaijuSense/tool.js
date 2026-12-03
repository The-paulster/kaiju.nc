// Role: render KAIJU Sense tool-range editor decorations. Keep tool parsing and
// range calculation in ../MetaToolModel.js.
const vscode = require("vscode");
const { areToolDecorationsEnabled, getWarpaintOptions } = require("../kaijuWarpaint/options");
const { TOOL_COLORS, getToolRanges } = require("../MetaToolModel");
const { getMachineModeForDocument, onDidChangeMachineMode } = require("../MetaMachineMode");

function registerKaijuSenseTool(context) {
	const decorationTypes = TOOL_COLORS.map(color => {
		const decorationType = vscode.window.createTextEditorDecorationType({
			gutterIconPath: makeToolMarkerUri(color),
			gutterIconSize: "contain",
			overviewRulerColor: color,
			overviewRulerLane: vscode.OverviewRulerLane.Left
		});

		context.subscriptions.push(decorationType);
		return decorationType;
	});
	let pendingUpdate;

	const scheduleUpdate = () => {
		clearTimeout(pendingUpdate);
		pendingUpdate = setTimeout(() => {
			updateVisibleToolDecorations(decorationTypes);
		}, 100);
	};

	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(scheduleUpdate),
		onDidChangeMachineMode(scheduleUpdate),
		vscode.window.onDidChangeVisibleTextEditors(scheduleUpdate),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === event.document)) {
				scheduleUpdate();
			}
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (
				event.affectsConfiguration("kaijuNC.syntax.toolDecorations.enabled")
				|| event.affectsConfiguration("kaijuNC.warpaint.markerCompositor.enabled")
			) {
				scheduleUpdate();
			}
		}),
		{
			dispose() {
				clearTimeout(pendingUpdate);
			}
		}
	);

	updateVisibleToolDecorations(decorationTypes);
}

function updateVisibleToolDecorations(decorationTypes) {
	for (const editor of vscode.window.visibleTextEditors) {
		updateToolDecorations(editor, decorationTypes);
	}
}

function updateToolDecorations(editor, decorationTypes) {
	const groupedDecorations = decorationTypes.map(() => []);
	const canShowToolDecorations = editor.document.languageId === "gcode"
		&& areToolDecorationsEnabled(editor.document);
	const warpaintOwnsMarkers = canShowToolDecorations
		&& getWarpaintOptions(editor.document).markerCompositorEnabled;

	if (canShowToolDecorations) {
		for (const range of getToolRanges(editor.document, getMachineModeForDocument(editor.document).motionOptions)) {
			for (let lineNumber = range.startLine; lineNumber <= range.endLine; lineNumber++) {
				const decoration = {
					range: new vscode.Range(lineNumber, 0, lineNumber, 0)
				};

				if (!warpaintOwnsMarkers) {
					groupedDecorations[range.colorIndex].push(decoration);
				}
			}
		}
	}

	for (let i = 0; i < decorationTypes.length; i++) {
		editor.setDecorations(decorationTypes[i], groupedDecorations[i]);
	}
}

function makeToolMarkerUri(color) {
	const svg = [
		"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"12\" height=\"16\" viewBox=\"0 0 12 16\">",
		`<rect x="4" y="0" width="4" height="16" rx="1" fill="${color}" fill-opacity="0.82"/>`,
		"</svg>"
	].join("");

	return vscode.Uri.parse(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
}

module.exports = {
	registerKaijuSenseTool
};
