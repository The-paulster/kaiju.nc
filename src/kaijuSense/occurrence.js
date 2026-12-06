// Role: choose which executed occurrence of a source line Sense presents: the
// first, unless another was chosen in a tooltip or Macro Hunter. Execution itself
// belongs to MetaExecutionTrace.
const { EventEmitter } = require("events");
const vscode = require("vscode");
const { getExecutionTrace, getLineOccurrence, getPathStep } = require("../MetaExecutionTrace");

// Run by links in Sense tooltips only, so not in the Command Palette.
const SELECT_COMMAND = "kaijuNC.sense.selectOccurrence";
const HUNTER_COMMAND = "kaijuNC.sense.openMacroHunter";

const events = new EventEmitter();
// Per document: { version, lines: Map(lineNumber -> 0-based occurrence) }.
const selections = new WeakMap();

function selectOccurrence(document, lineNumber, occurrence) {
	if (!Number.isInteger(lineNumber) || !Number.isInteger(occurrence) || occurrence < 0) return;
	let selection = selections.get(document);
	if (!selection || selection.version !== document.version) {
		selections.set(document, selection = { version: document.version, lines: new Map() });
	}
	if (occurrence) selection.lines.set(lineNumber, occurrence);
	else selection.lines.delete(lineNumber);
	events.emit("change", document, lineNumber);
}

// An edit can renumber lines and passes, so it forgets the selection.
function getSelectedOccurrence(document, lineNumber) {
	const selection = selections.get(document);
	return selection && selection.version === document.version && selection.lines.get(lineNumber) || 0;
}

function onDidChangeSelectedOccurrence(listener) {
	events.on("change", listener);
	return { dispose: () => events.off("change", listener) };
}

// { execution, occurrence, count, note }. Without execution the line is read top
// to bottom, and note says why.
function getSenseExecution(document, lineNumber, wanted = getSelectedOccurrence(document, lineNumber)) {
	const trace = getExecutionTrace(document);
	if (!trace || !trace.executionPath) return { execution: undefined, note: vscode.l10n.t("Trace not ready; read top to bottom") };
	const found = getLineOccurrence(trace, lineNumber, wanted);
	if (!found) return { execution: undefined, note: vscode.l10n.t("Not reached by Trace; read top to bottom") };
	return {
		execution: { path: trace.executionPath, step: found.step, readStep: getPathStep },
		occurrence: found.occurrence,
		count: found.count
	};
}

// Reads once the walk is there. An occurrence reached only after a long loop takes
// a while: let other work run, and give up when the hover is no longer wanted.
function readAfterWalk(document, token, advance, read) {
	return advance() ? read() : finishWalk(document, token, advance, read);
}

async function finishWalk(document, token, advance, read) {
	const version = document.version;
	do {
		await new Promise(resolve => setImmediate(resolve));
		if (document.version !== version || (token && token.isCancellationRequested)) return undefined;
	} while (!advance());
	return read();
}

// Where a tooltip's links act. Without a character the caret is already there.
function getOccurrencePlace(document, line, character) {
	return { uri: document.uri.toString(), version: document.version, line, character };
}

function registerKaijuSenseOccurrence(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand(SELECT_COMMAND, async target => {
			const editor = findEditor(target);
			if (!editor || editor.document.version !== target.version) return;
			selectOccurrence(editor.document, target.line, target.occurrence);
			if (Number.isInteger(target.character)) await showHoverAgain(editor, target);
		}),
		vscode.commands.registerCommand(HUNTER_COMMAND, async target => {
			const editor = findEditor(target);
			if (!editor) return;
			if (Number.isInteger(target.character)) await moveCaret(editor, target);
			await vscode.commands.executeCommand("kaijuNC.macroHistory");
		})
	);
}

function findEditor(target) {
	const isTarget = editor => editor && editor.document.uri.toString() === (target && target.uri);
	const editor = isTarget(vscode.window.activeTextEditor)
		? vscode.window.activeTextEditor
		: vscode.window.visibleTextEditors.find(isTarget);
	return editor && Number.isInteger(target.line) && target.line >= 0 && target.line < editor.document.lineCount ? editor : undefined;
}

// VS Code only reads an open hover again if it is hidden and shown at the caret.
// The caret on that line also brings Macro Hunter to it.
async function showHoverAgain(editor, target) {
	await moveCaret(editor, target);
	await vscode.commands.executeCommand("editor.action.hideHover");
	await vscode.commands.executeCommand("editor.action.showHover", { focus: "noAutoFocus" });
}

async function moveCaret(editor, { line, character }) {
	if (editor !== vscode.window.activeTextEditor) {
		editor = await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn });
	}
	const position = new vscode.Position(line, character);
	editor.selection = new vscode.Selection(position, position);
}

module.exports = {
	SELECT_COMMAND,
	HUNTER_COMMAND,
	registerKaijuSenseOccurrence,
	selectOccurrence,
	getSelectedOccurrence,
	getOccurrencePlace,
	onDidChangeSelectedOccurrence,
	getSenseExecution,
	readAfterWalk
};
