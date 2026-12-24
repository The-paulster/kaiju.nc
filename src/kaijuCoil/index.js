// Role: the Coil sidebar view and its command. It follows the caret, gives the
// session the program around it, and makes the edit when asked. What is shown and
// written belongs to session.js, reading the program to reader.js.
const vscode = require("vscode");
const { onDidChangeExecutionTrace } = require("../MetaExecutionTrace");
const { advancePathWalk } = require("../MetaMotionEngine");
const { getMachineModeForDocument, getMotionOptions, onDidChangeMachineMode } = require("../MetaMachineMode");
const { parseMacroRanges } = require("../MetaMacroEngine");
const { getSenseExecution, onDidChangeSelectedOccurrence } = require("../kaijuSense/occurrence");
const { readProgram } = require("./reader");
const { createSession } = require("./session");
const { renderCoilHtml } = require("./page");

const VIEW_ID = "kaijuNC.coil";
// The view (and its activity-bar icon) shows only while a G-code editor is visible.
const AVAILABLE_CONTEXT = "kaijuNC.coil.available";
const COMMAND_ID = "kaijuNC.coil";
const REFRESH_DELAY_MS = 75;
// A long loop is walked in slices, so the editor keeps answering.
const WALK_SLICE_MS = 30;

function registerKaijuCoil(context) {
	const provider = new CoilViewProvider();
	context.subscriptions.push(
		provider,
		vscode.window.registerWebviewViewProvider(VIEW_ID, provider, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.commands.registerCommand(COMMAND_ID, async () => {
			await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
			provider.refresh();
		}),
		vscode.window.onDidChangeActiveTextEditor(() => provider.refresh()),
		vscode.window.onDidChangeVisibleTextEditors(updateAvailability),
		vscode.workspace.onDidOpenTextDocument(updateAvailability),
		vscode.window.onDidChangeTextEditorSelection(event => {
			if (event.textEditor === vscode.window.activeTextEditor) provider.refresh();
		}),
		vscode.workspace.onDidChangeTextDocument(event => provider.noteEdit(event)),
		vscode.workspace.onDidCloseTextDocument(document => provider.forget(document)),
		onDidChangeMachineMode(() => provider.refresh()),
		onDidChangeExecutionTrace(() => provider.refresh()),
		onDidChangeSelectedOccurrence(() => provider.refresh())
	);
	updateAvailability();
}

function updateAvailability() {
	const available = (vscode.window.visibleTextEditors || []).some(editor => editor.document.languageId === "gcode");
	vscode.commands.executeCommand("setContext", AVAILABLE_CONTEXT, available);
}

class CoilViewProvider {
	constructor() {
		this.session = createSession();
		this.decoration = vscode.window.createTextEditorDecorationType({
			isWholeLine: true, backgroundColor: "rgba(255, 213, 0, 0.06)",
			borderWidth: "0 0 0 2px", borderStyle: "solid", borderColor: "rgba(255, 213, 0, 0.7)"
		});
	}

	dispose() {
		clearTimeout(this.timer);
		this.decoration.dispose();
	}

	resolveWebviewView(view) {
		this.view = view;
		view.webview.options = { enableScripts: true };
		view.webview.html = renderCoilHtml();
		view.webview.onDidReceiveMessage(message => this.receive(message));
		view.onDidChangeVisibility(() => this.refresh());
		view.onDidDispose(() => {
			this.view = undefined;
			this.decorate();
		});
		this.refresh();
	}

	refresh() {
		clearTimeout(this.timer);
		if (!this.view) return;
		if (!this.view.visible) this.decorate();
		else this.timer = setTimeout(() => this.follow(), REFRESH_DELAY_MS);
	}

	// The place to show: the caret, or where a change is waiting to be written.
	getPlace() {
		if (this.pinned) return this.pinned;
		const editor = vscode.window.activeTextEditor;
		if (editor && editor.document.languageId === "gcode") return { document: editor.document, line: editor.selection.active.line };
		// Another kind of tab: what was shown stays.
		const { program } = this.session;
		return program && !program.document.isClosed ? { document: program.document, line: Math.min(program.lineNumber, program.document.lineCount - 1) } : undefined;
	}

	follow() {
		if (!this.view || !this.view.visible) return;
		const place = this.getPlace();
		if (!place) {
			this.view.webview.postMessage({ type: "model", model: { unavailable: vscode.l10n.t("Open a G-code program to use Coil.") } });
			return;
		}
		const options = getMotionOptions(place.document);
		const { execution } = getSenseExecution(place.document, place.line);
		if (!advancePathWalk(place.document, options, "motion", execution && { ...execution, step: execution.step + 1 }, WALK_SLICE_MS)) {
			this.timer = setTimeout(() => this.follow(), 0);
			return;
		}
		const program = this.read(place, options);
		if (this.pinned && this.session.program.document === place.document) this.session.rebase(program);
		else this.session.follow(program);
		this.show();
	}

	read({ document, line }, options = getMotionOptions(document)) {
		const { machineSettings } = getMachineModeForDocument(document);
		const ranges = machineSettings ? parseMacroRanges(machineSettings.usableMacros) : [];
		// A new shape picked on a line that has an arc stays until the caret leaves the line.
		const { program } = this.session;
		const asNew = Boolean(program && program.asNew && program.document === document && program.lineNumber === line);
		return readProgram(document, line, options, { asNew, usableMacros: ranges.length ? { ranges, machine: machineSettings.label } : undefined });
	}

	show() {
		const { session } = this;
		const { program } = session;
		const model = session.view();
		this.canApply = model.canApply;
		const isPinned = session.isPinned();
		if (!isPinned) this.pinned = undefined;
		else if (!this.pinned) this.pinned = { document: program.document, line: program.lineNumber };
		this.view.description = this.describe();
		this.view.webview.postMessage({ type: "model", model });
		this.decorate();
	}

	describe() {
		const { kind, lineNumber, block, arc, unavailable, replaceBlank } = this.session.program;
		if (unavailable) return "";
		if (kind === "block") return vscode.l10n.t("lines {0} to {1}", block.start + 1, block.end + 1);
		if (kind === "arc" && this.session.state.shape === "arc") return arc.lineOut ? vscode.l10n.t("lines {0} and {1}", lineNumber + 1, arc.lineOut.lineNumber + 1) : vscode.l10n.t("line {0}", lineNumber + 1);
		return replaceBlank ? vscode.l10n.t("new, on line {0}", lineNumber + 1) : vscode.l10n.t("new, after line {0}", lineNumber + 1);
	}

	// Marks the lines Replace would write again.
	decorate() {
		const { program, written } = this.session;
		const shown = this.view && this.view.visible && program && written && !program.replaceBlank ? written.edits.filter(edit => edit.count) : [];
		for (const editor of vscode.window.visibleTextEditors || []) {
			if (editor.document.languageId !== "gcode") continue;
			const edits = program && editor.document === program.document ? shown : [];
			editor.setDecorations(this.decoration, edits.map(edit => new vscode.Range(edit.line, 0, Math.min(edit.line + edit.count, editor.document.lineCount) - 1, 0)));
		}
	}

	receive(message) {
		if (!message || typeof message.type !== "string") return undefined;
		if (message.type === "ready") return this.refresh();
		if (!this.session.program) return undefined;
		if (message.type === "apply") return this.apply();
		if (message.type === "reset") {
			this.pinned = undefined;
			this.session.handle(message);
			return this.follow();
		}
		this.session.handle(message);
		return this.show();
	}

	// One undo step. Nothing is written over lines that changed since they were read.
	async apply() {
		const { session } = this;
		const { program, written } = session;
		const { document } = program;
		if (!written || !this.canApply || document.isClosed) return;
		if (document.version !== program.version) {
			this.follow();
			return;
		}
		const edit = new vscode.WorkspaceEdit();
		const lineEnd = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
		for (const { line, count, texts } of written.edits) {
			const text = texts.join(lineEnd);
			const last = line + count - 1;
			if (count) edit.replace(document.uri, new vscode.Range(line, 0, last, document.lineAt(last).text.length), text);
			else if (line < document.lineCount) edit.insert(document.uri, new vscode.Position(line, 0), text + lineEnd);
			else edit.insert(document.uri, new vscode.Position(line - 1, document.lineAt(line - 1).text.length), lineEnd + text);
		}
		const first = Math.min(...written.edits.map(item => item.line));
		this.applying = true;
		try {
			if (!await vscode.workspace.applyEdit(edit)) return;
		} finally {
			this.applying = false;
		}
		session.remember();
		this.pinned = undefined;
		// What was written is what is shown next.
		const line = Math.min(first, document.lineCount - 1);
		const editor = (vscode.window.visibleTextEditors || []).find(item => item.document === document);
		if (editor) {
			editor.selection = new vscode.Selection(line, 0, line, 0);
			editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
		}
		session.load(this.read({ document, line }));
		this.show();
	}

	// A waiting change stays on its line while the program is edited around it.
	noteEdit(event) {
		if (event.document.languageId !== "gcode" || this.applying) return;
		if (this.pinned && event.document === this.pinned.document) {
			for (const { range, text } of [...event.contentChanges].sort((a, b) => b.range.start.line - a.range.start.line)) {
				const isBefore = range.end.line < this.pinned.line || range.end.line === this.pinned.line && range.end.character === 0;
				if (isBefore) this.pinned.line = Math.max(0, this.pinned.line + text.split("\n").length - 1 - (range.end.line - range.start.line));
			}
			this.pinned.line = Math.min(this.pinned.line, event.document.lineCount - 1);
		}
		this.refresh();
	}

	forget(document) {
		if (this.pinned && this.pinned.document === document) this.pinned = undefined;
		this.refresh();
	}
}

module.exports = { registerKaijuCoil };
