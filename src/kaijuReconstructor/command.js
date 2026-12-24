// Role: own KAIJU Reconstructor command-palette formatting flow and the Toggle
// Comment command. Keep the formatting engine and default options in
// formatter.js/options.js, and what a toggled line becomes in commentToggle.js.
const vscode = require("vscode");
const {
	formatDocumentText,
	makeFormatEdits
} = require("./formatter");
const { getFormattingOptions } = require("./options");
const { toggleLineComments } = require("./commentToggle");

function registerFormatCommand(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand("kaijuNC.formatDocument", async () => {
			await runFormatCommand();
		}),
		vscode.commands.registerCommand("kaijuNC.toggleComment", async () => {
			await runToggleCommentCommand();
		})
	);
}

async function runToggleCommentCommand() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before toggling a comment."));
		return;
	}

	const { document, selections } = editor;
	const lineNumbers = new Set();
	for (const { start, end } of selections) {
		// A selection that ends before a line's first character leaves that line out.
		const last = end.line > start.line && end.character === 0 ? end.line - 1 : end.line;
		for (let line = start.line; line <= last; line++) lineNumbers.add(line);
	}

	const lines = [...lineNumbers];
	const before = lines.map(line => document.lineAt(line).text);
	const after = toggleLineComments(before, getFormattingOptions(document));
	// How far the code on each changed line moves, to keep the caret on it.
	const shifts = new Map();
	const isDone = await editor.edit(editBuilder => {
		lines.forEach((line, index) => {
			if (after[index] === before[index]) return;
			shifts.set(line, { by: after[index].length > before[index].length ? 3 : -3, max: after[index].length });
			editBuilder.replace(new vscode.Range(line, 0, line, before[index].length), after[index]);
		});
	});

	if (!isDone || !shifts.size) {
		return;
	}

	const move = position => {
		const shift = shifts.get(position.line);
		return shift ? new vscode.Position(position.line, Math.max(0, Math.min(shift.max, position.character + shift.by))) : position;
	};
	editor.selections = selections.map(({ anchor, active }) => new vscode.Selection(move(anchor), move(active)));
}

async function runFormatCommand() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before formatting."));
		return;
	}

	const selectedOptions = await showFormatOptions(editor.document);

	if (!selectedOptions) {
		return;
	}

	const options = getFormattingOptions(editor.document, selectedOptions);
	const originalText = editor.document.getText();
	const formattedText = formatDocumentText(originalText, options);

	if (formattedText === originalText) {
		vscode.window.showInformationMessage(vscode.l10n.t("KAIJU.NC: No formatting changes needed."));
		return;
	}

	const edits = makeFormatEdits(editor.document, formattedText);

	await editor.edit(editBuilder => {
		for (const { range, text } of edits) editBuilder.replace(range, text);
	});
}

function showFormatOptions(document) {
	return new Promise(resolve => {
		const defaults = getFormattingOptions(document);
		const quickPick = vscode.window.createQuickPick();
		const decimalItems = Array.from({ length: 10 }, (_, decimalPlaces) => ({
			label: vscode.l10n.t("Decimal places: {0}", decimalPlaces),
			description: decimalPlaces === 1
				? vscode.l10n.t("1 digit after the decimal")
				: vscode.l10n.t("{0} digits after the decimal", decimalPlaces),
			decimalPlaces
		}));
		const semicolonItem = {
			label: vscode.l10n.t("Auto semicolon inserter"),
			description: vscode.l10n.t("Add ; after code, before comments"),
			autoSemicolon: true
		};
		let activeDecimalItem = decimalItems[defaults.decimalPlaces] || decimalItems[3];
		let accepted = false;

		quickPick.title = vscode.l10n.t("KAIJU.NC Format Options");
		quickPick.placeholder = vscode.l10n.t("Choose options, then press Enter. Escape cancels.");
		quickPick.canSelectMany = true;
		quickPick.items = [
			...decimalItems,
			semicolonItem
		];
		quickPick.selectedItems = [
			activeDecimalItem,
			...(defaults.autoSemicolon ? [semicolonItem] : [])
		];

		quickPick.onDidChangeSelection(selection => {
			const decimalSelections = selection.filter(item => typeof item.decimalPlaces === "number");
			const otherSelections = selection.filter(item => typeof item.decimalPlaces !== "number");

			if (decimalSelections.length === 0) {
				quickPick.selectedItems = [
					activeDecimalItem,
					...otherSelections
				];
				return;
			}

			const nextDecimalItem = decimalSelections.find(item => item !== activeDecimalItem) || decimalSelections[0];

			if (nextDecimalItem !== activeDecimalItem || decimalSelections.length > 1) {
				activeDecimalItem = nextDecimalItem;
				quickPick.selectedItems = [
					activeDecimalItem,
					...otherSelections
				];
			}
		});

		quickPick.onDidAccept(() => {
			accepted = true;
			const selectedItems = [...quickPick.selectedItems];
			const decimalItem = selectedItems.find(item => typeof item.decimalPlaces === "number") || activeDecimalItem;

			resolve({
				decimalPlaces: decimalItem.decimalPlaces,
				autoSemicolon: selectedItems.some(item => item.autoSemicolon)
			});

			quickPick.hide();
		});

		quickPick.onDidHide(() => {
			if (!accepted) {
				resolve(undefined);
			}

			quickPick.dispose();
		});

		quickPick.show();
	});
}

module.exports = {
	registerFormatCommand
};
