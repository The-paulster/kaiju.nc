// Role: own KAIJU Rangefinder selection commands. Keep shared tool modeling in
// MetaToolModel.js and protected-text parsing in MetaTextRanges.js.
const vscode = require("vscode");
const { getToolRanges } = require("../MetaToolModel");
const { getMotionOptions, getSemicolonMode } = require("../MetaMachineMode");
const { createLabelReader, maskProgramLines } = require("../MetaSubprograms");

function registerKaijuRangefinder(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand("kaijuNC.rangefinder", async () => {
			await runKaijuRangefinderCommand();
		})
	);
}

async function runKaijuRangefinderCommand() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before using KAIJU Rangefinder."));
		return;
	}

	const action = await vscode.window.showQuickPick([
		{
			label: vscode.l10n.t("Current Tool Range"),
			description: vscode.l10n.t("Select the tool section at the cursor"),
			rangefinderAction: "currentTool"
		},
		{
			label: vscode.l10n.t("Tool Range..."),
			description: vscode.l10n.t("Pick a tool section to select"),
			rangefinderAction: "tool"
		},
		{
			label: vscode.l10n.t("Between N Labels..."),
			description: vscode.l10n.t("Pick a start and end N label"),
			rangefinderAction: "labels"
		},
		{
			label: vscode.l10n.t("Current N Block"),
			description: vscode.l10n.t("Select from the current N label to the next one"),
			rangefinderAction: "currentNBlock"
		}
	], {
		placeHolder: "KAIJU Rangefinder"
	});

	if (!action) {
		return;
	}

	if (action.rangefinderAction === "currentTool") {
		selectCurrentToolRange(editor);
	} else if (action.rangefinderAction === "tool") {
		await selectPickedToolRange(editor);
	} else if (action.rangefinderAction === "labels") {
		await selectBetweenLabels(editor);
	} else if (action.rangefinderAction === "currentNBlock") {
		selectCurrentNBlock(editor);
	}
}

function selectCurrentToolRange(editor) {
	const toolRanges = getToolRanges(editor.document, getMotionOptions(editor.document));
	const currentRange = findCurrentToolRange(toolRanges, editor.selection.active.line);

	if (!currentRange) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU Rangefinder could not find a tool range at the cursor."));
		return;
	}

	applyLineSelection(editor, currentRange.startLine, currentRange.endLine);
	vscode.window.showInformationMessage(formatSelectionMessage(currentRange.tool, currentRange.startLine, currentRange.endLine));
}

async function selectPickedToolRange(editor) {
	const toolRanges = getToolRanges(editor.document, getMotionOptions(editor.document));

	if (!toolRanges.length) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU Rangefinder could not find any tool ranges in this file."));
		return;
	}

	const item = await vscode.window.showQuickPick(toolRanges.map(range => ({
		label: range.tool,
		description: formatLineSpan(range.startLine, range.endLine),
		detail: getLinePreview(editor.document, range.startLine),
		range
	})), {
		placeHolder: vscode.l10n.t("Select a tool range")
	});

	if (!item) {
		return;
	}

	applyLineSelection(editor, item.range.startLine, item.range.endLine);
	vscode.window.showInformationMessage(formatSelectionMessage(item.range.tool, item.range.startLine, item.range.endLine));
}

async function selectBetweenLabels(editor) {
	const labels = buildLabelItems(editor.document);

	if (labels.length < 2) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU Rangefinder needs at least two N labels to select between labels."));
		return;
	}

	const start = await vscode.window.showQuickPick(labels, {
		placeHolder: vscode.l10n.t("Start N label")
	});

	if (!start) {
		return;
	}

	const end = await vscode.window.showQuickPick(labels, {
		placeHolder: vscode.l10n.t("End N label")
	});

	if (!end) {
		return;
	}

	const startLine = Math.min(start.lineNumber, end.lineNumber);
	const endLine = Math.max(start.lineNumber, end.lineNumber);
	applyLineSelection(editor, startLine, endLine);
	vscode.window.showInformationMessage(vscode.l10n.t("KAIJU Rangefinder selected {0}.", formatLineSpan(startLine, endLine)));
}

function selectCurrentNBlock(editor) {
	const block = findCurrentNBlock(editor.document, editor.selection.active.line);

	if (!block) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU Rangefinder could not find an N block at the cursor."));
		return;
	}

	applyLineSelection(editor, block.startLine, block.endLine);
	vscode.window.showInformationMessage(formatSelectionMessage(block.label, block.startLine, block.endLine));
}

function findCurrentToolRange(toolRanges, lineNumber) {
	return toolRanges.find(range => lineNumber >= range.startLine && lineNumber <= range.endLine);
}

function findCurrentNBlock(document, lineNumber) {
	const labels = buildLabelItems(document);
	const currentLabelIndex = labels.findIndex((label, index) => {
		const nextLabel = labels[index + 1];
		return lineNumber >= label.lineNumber && (!nextLabel || lineNumber < nextLabel.lineNumber);
	});

	if (currentLabelIndex === -1) {
		return undefined;
	}

	const label = labels[currentLabelIndex];
	const nextLabel = labels[currentLabelIndex + 1];

	return {
		label: label.label,
		startLine: label.lineNumber,
		endLine: nextLabel ? nextLabel.lineNumber - 1 : document.lineCount - 1
	};
}

function buildLabelItems(document) {
	const labels = [];
	const lines = Array.from({ length: document.lineCount }, (_, lineNumber) => document.lineAt(lineNumber).text);
	const codeLines = maskProgramLines(lines, getSemicolonMode(document) === "comment");
	const readLabel = createLabelReader();

	for (const [lineNumber, line] of lines.entries()) {
		// This list also has labels written as "N 20".
		const label = readLabel(codeLines[lineNumber].replace(/^(\s*)N\s+(?=\d)/i, "$1N"));

		if (!label) {
			continue;
		}

		labels.push({
			label: label.text,
			description: `L${lineNumber + 1}`,
			detail: line.trim(),
			lineNumber,
			value: Number(label.number)
		});
	}

	return labels;
}

function applyLineSelection(editor, startLine, endLine) {
	const selectionRange = makeSelectionRange(editor.document, startLine, endLine);
	editor.selection = new vscode.Selection(selectionRange.start, selectionRange.end);
	editor.revealRange(selectionRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

function makeSelectionRange(document, startLine, endLine) {
	const safeStartLine = clampLine(document, startLine);
	const safeEndLine = clampLine(document, endLine);
	const orderedStartLine = Math.min(safeStartLine, safeEndLine);
	const orderedEndLine = Math.max(safeStartLine, safeEndLine);
	const start = new vscode.Position(orderedStartLine, 0);
	const end = new vscode.Position(orderedEndLine, document.lineAt(orderedEndLine).text.length);

	return new vscode.Range(start, end);
}

function clampLine(document, lineNumber) {
	return Math.max(0, Math.min(document.lineCount - 1, lineNumber));
}

function formatSelectionMessage(name, startLine, endLine) {
	return vscode.l10n.t("KAIJU Rangefinder selected {0}: {1}.", name, formatLineSpan(startLine, endLine));
}

function formatLineSpan(startLine, endLine) {
	return `L${startLine + 1}-L${endLine + 1}`;
}

function getLinePreview(document, lineNumber) {
	const preview = document.lineAt(lineNumber).text.trim();
	return preview.length > 120 ? `${preview.slice(0, 117)}...` : preview;
}

module.exports = {
	registerKaijuRangefinder,
	findCurrentToolRange,
	findCurrentNBlock,
	makeSelectionRange
};
