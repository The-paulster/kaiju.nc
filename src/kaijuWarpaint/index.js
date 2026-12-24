// Role: draw the tool stripes in the editor gutter. Keep tool parsing and range
// calculation in ../MetaToolModel.js.
const vscode = require("vscode");
const { TOOL_COLORS, getToolRanges } = require("../MetaToolModel");
const { getMotionOptions, onDidChangeMachineMode } = require("../MetaMachineMode");
const { areToolDecorationsEnabled } = require("./options");

// The stripe is the left 4 px of a 10 px icon. VS Code centres gutter icons, so
// a narrower icon would move it. It overlaps the lines above and below by 1 px
// to leave no gap between them.
const STRIPE_WIDTH = 4;
const ICON_WIDTH = 10;
const ICON_HEIGHT = 18;
const ICON_TOP = -1;

let pendingUpdate;
const stripeTypes = new Map();

function registerKaijuWarpaint(context) {
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(scheduleUpdate),
		onDidChangeMachineMode(scheduleUpdate),
		vscode.window.onDidChangeVisibleTextEditors(scheduleUpdate),
		// Changing a file's language closes it and opens it again in the same editor.
		vscode.workspace.onDidOpenTextDocument(document => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === document)) {
				scheduleUpdate();
			}
		}),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === event.document)) {
				scheduleUpdate();
			}
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (["syntax.toolDecorations.enabled", "machineProfiles.blockDelete"].some(key => event.affectsConfiguration(`kaijuNC.${key}`))) {
				scheduleUpdate();
			}
		}),
		{
			dispose() {
				clearTimeout(pendingUpdate);
				for (const stripeType of stripeTypes.values()) {
					stripeType.dispose();
				}
				stripeTypes.clear();
			}
		}
	);

	updateVisibleEditors();
}

function scheduleUpdate() {
	clearTimeout(pendingUpdate);
	pendingUpdate = setTimeout(updateVisibleEditors, 100);
}

function updateVisibleEditors() {
	for (const editor of vscode.window.visibleTextEditors) {
		updateToolStripes(editor);
	}
}

function updateToolStripes(editor) {
	for (const stripeType of stripeTypes.values()) {
		editor.setDecorations(stripeType, []);
	}

	const { document } = editor;

	if (document.languageId !== "gcode" || !areToolDecorationsEnabled(document)) {
		return;
	}

	const decorations = new Map();

	for (const range of getToolRanges(document, getMotionOptions(document))) {
		const stripeType = getStripeType(TOOL_COLORS[range.colorIndex]);

		if (!decorations.has(stripeType)) {
			decorations.set(stripeType, []);
		}
		for (let lineNumber = range.startLine; lineNumber <= range.endLine; lineNumber++) {
			decorations.get(stripeType).push({ range: new vscode.Range(lineNumber, 0, lineNumber, 0) });
		}
	}

	for (const [stripeType, ranges] of decorations) {
		editor.setDecorations(stripeType, ranges);
	}
}

function getStripeType(color) {
	if (!stripeTypes.has(color)) {
		stripeTypes.set(color, vscode.window.createTextEditorDecorationType({
			gutterIconPath: makeStripeUri(color),
			gutterIconSize: "contain",
			rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed
		}));
	}

	return stripeTypes.get(color);
}

function makeStripeUri(color) {
	const makeRect = (width, fill, opacity) =>
		`<rect x="0" y="${ICON_TOP}" width="${width}" height="${ICON_HEIGHT}" fill="${fill}" fill-opacity="${opacity}"/>`;
	const svg = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_WIDTH}" height="${ICON_HEIGHT}" viewBox="0 ${ICON_TOP} ${ICON_WIDTH} ${ICON_HEIGHT}" shape-rendering="crispEdges">`,
		makeRect(ICON_WIDTH, "#ffffff", "0.001"),
		makeRect(STRIPE_WIDTH, color, "0.92"),
		"</svg>"
	].join("");

	return vscode.Uri.parse(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
}

module.exports = {
	registerKaijuWarpaint
};
