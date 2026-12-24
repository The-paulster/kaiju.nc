// Role: own the KAIJU N Map command and panel: which program it shows, when it
// refreshes, and jumping to the code. The map is built in model.js and drawn by
// page.js.
const vscode = require("vscode");
const { getExecutionTrace, onDidChangeExecutionTrace, scheduleExecutionTrace } = require("../MetaExecutionTrace");
const { createReportSource } = require("../MetaReportSource");
const { buildNMap } = require("./model");
const { renderNMapHtml } = require("./page");

const source = createReportSource();
let panel;
let pageReady = false;
let shownVersion;
// The run on the map now. Drawing it again would take away the block being clicked.
let shownTrace;

function registerKaijuNMap(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand("kaijuNC.nMap", openNMap),
		onDidChangeExecutionTrace(document => {
			if (isSource(document)) sendMap();
		}),
		vscode.window.onDidChangeTextEditorSelection(event => {
			if (isSource(event.textEditor.document)) sendCaret(event.textEditor);
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			if (isSource(document)) post({ type: "closed" });
		}),
		{ dispose: () => panel && panel.dispose() }
	);
}

function openNMap() {
	const editor = vscode.window.activeTextEditor;
	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before opening the N Map."));
		return;
	}
	source.capture(editor);
	shownVersion = shownTrace = undefined;
	if (!panel) {
		pageReady = false;
		panel = vscode.window.createWebviewPanel("kaijuNMap", vscode.l10n.t("KAIJU N Map"), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, retainContextWhenHidden: true });
		panel.onDidDispose(() => {
			panel = undefined;
			source.clear();
		});
		panel.onDidChangeViewState(() => sendMap());
		panel.webview.onDidReceiveMessage(handleMessage);
		panel.webview.html = renderNMapHtml();
	} else {
		panel.reveal(undefined, true);
	}
	scheduleExecutionTrace(editor.document);
	sendMap();
	sendCaret(editor);
}

function isSource(document) {
	const current = panel && source.get();
	return Boolean(current) && document.uri.toString() === current.document.uri.toString();
}

function post(message) {
	if (panel && pageReady) panel.webview.postMessage(message);
}

// While Trace runs, the last map stays up, marked as updating.
function sendMap() {
	const current = panel && panel.visible && source.get();
	if (!current) return;
	const { document } = current;
	const trace = getExecutionTrace(document);
	const finished = trace && trace.status !== "running" && trace.executionPath ? trace : undefined;
	// A setting that changed while a panel had the focus leaves none to wait for.
	if (!trace && shownVersion !== undefined && !document.isClosed) scheduleExecutionTrace(document);
	if (!finished && shownVersion !== undefined) {
		shownTrace = undefined;
		post({ type: "updating" });
		return;
	}
	if (!pageReady || (finished && finished === shownTrace)) return;
	shownVersion = document.version;
	shownTrace = finished;
	post({ type: "map", version: document.version, file: getFileName(document), map: buildNMap(document, finished) });
}

function sendCaret(editor) {
	post({ type: "caret", line: editor.selection.active.line });
}

async function handleMessage(message) {
	if (!message) return;
	if (message.type === "ready") {
		pageReady = true;
		shownTrace = undefined;
		sendMap();
		const current = source.get();
		const editor = current && vscode.window.visibleTextEditors.find(candidate => candidate.document === current.document);
		if (editor) sendCaret(editor);
	} else if (message.type === "go") {
		await goToLine(message);
	}
}

// Ignores a click on a map the program has since left.
async function goToLine({ line, version }) {
	const current = source.get();
	if (!current || current.document.version !== version || !Number.isInteger(line) || line < 0 || line >= current.document.lineCount) return;
	const editor = await vscode.window.showTextDocument(current.document, { viewColumn: current.viewColumn });
	const position = new vscode.Position(line, 0);
	editor.selection = new vscode.Selection(position, position);
	editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

function getFileName(document) {
	return String(document.fileName || document.uri.path || "").split(/[\\/]/).pop();
}

module.exports = { registerKaijuNMap };
