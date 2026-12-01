// Activates the real extension against a recording fake of the VS Code API,
// then drives the features no other unit test loads: Sense (hover, status bar,
// macro hover, N-label navigation, tool marks), the Trace status bar and the
// Format command. The real-host integration suite covers the same paths in VS
// Code itself; this keeps them in the fast suite and in coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { vscode, makeDocument, configurationValues } = require("./helpers");
const packageJson = require("../package.json");

const listeners = new Map();
const registered = { commands: new Map(), hoverProviders: [], definitionProviders: [], formattingProviders: [] };
const statusBarItems = [];
const messages = [];
let quickPickChoice = "accept";

const disposable = () => ({ dispose() {} });
const listenersFor = name => listeners.get(name) || listeners.set(name, []).get(name);
const event = name => listener => {
	listenersFor(name).push(listener);
	return { dispose: () => listenersFor(name).splice(listenersFor(name).indexOf(listener), 1) };
};
const fire = (name, value) => Promise.all(listenersFor(name).map(listener => listener(value)));

class Position {
	constructor(line, character) { this.line = line; this.character = character; }
}
class Selection {
	constructor(anchorLine, anchorCharacter, activeLine, activeCharacter) {
		const anchor = anchorLine instanceof Position ? anchorLine : new Position(anchorLine, anchorCharacter);
		const active = anchorCharacter instanceof Position ? anchorCharacter : activeLine === undefined ? anchor : new Position(activeLine, activeCharacter);
		this.anchor = anchor; this.active = active; this.start = anchor; this.end = active;
		this.isEmpty = anchor.line === active.line && anchor.character === active.character;
	}
}
const makeUri = text => ({ toString: () => text, fsPath: text.replace(/^file:\/\//, ""), path: text.replace(/^file:\/\//, ""), scheme: text.split(":")[0] || "file", with: () => makeUri(text) });

Object.assign(vscode, {
	Position,
	Selection,
	Hover: class Hover { constructor(contents, range) { this.contents = Array.isArray(contents) ? contents : [contents]; this.range = range; } },
	Location: class Location { constructor(uri, range) { this.uri = uri; this.range = range; } },
	TextEdit: { replace: (range, newText) => ({ range, newText }) },
	ViewColumn: { Active: -1, Beside: -2, One: 1 },
	StatusBarAlignment: { Left: 1, Right: 2 },
	DecorationRangeBehavior: { ClosedClosed: 1 },
	OverviewRulerLane: { Left: 1, Center: 2 },
	TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
	ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
	Uri: { parse: makeUri, file: file => makeUri(`file://${file}`), from: parts => makeUri(`${parts.scheme}:${parts.path || ""}`), joinPath: (base, ...parts) => makeUri(path.posix.join(base.toString(), ...parts)) },
	env: { clipboard: { readText: async () => "", writeText: async () => {} } },
	commands: {
		registerCommand(id, handler) {
			assert.ok(!registered.commands.has(id), `${id} is registered once`);
			registered.commands.set(id, handler);
			return { dispose: () => registered.commands.delete(id) };
		},
		executeCommand: async (id, ...args) => registered.commands.has(id) ? registered.commands.get(id)(...args) : undefined
	},
	languages: {
		registerHoverProvider: (selector, provider) => { registered.hoverProviders.push(provider); return disposable(); },
		registerDefinitionProvider: (selector, provider) => { registered.definitionProviders.push(provider); return disposable(); },
		registerDocumentFormattingEditProvider: (selector, provider) => { registered.formattingProviders.push(provider); return disposable(); },
		createDiagnosticCollection: () => {
			const entries = new Map();
			return { set: (uri, value) => entries.set(uri.toString(), value), get: uri => entries.get(uri.toString()), delete: uri => entries.delete(uri.toString()), clear: () => entries.clear(), dispose() {}, entries };
		}
	}
});

Object.assign(vscode.MarkdownString.prototype, {
	appendText(text) { this.value += text; return this; },
	appendCodeblock(code, language = "") { this.value += `\n\`\`\`${language}\n${code}\n\`\`\`\n`; return this; }
});

Object.assign(vscode.window, {
	activeTextEditor: undefined,
	visibleTextEditors: [],
	createStatusBarItem(alignment, priority) {
		const item = { alignment, priority, text: "", visible: false, show() { this.visible = true; }, hide() { this.visible = false; }, dispose() {} };
		statusBarItems.push(item);
		return item;
	},
	createTextEditorDecorationType: options => ({ key: `decoration-${Math.random()}`, options, dispose() {} }),
	createOutputChannel: () => ({ appendLine() {}, append() {}, show() {}, clear() {}, dispose() {} }),
	createWebviewPanel: () => { throw new Error("no webview panels in this test"); },
	registerWebviewViewProvider: disposable,
	createQuickPick() {
		const handlers = {};
		return {
			items: [], selectedItems: [],
			onDidChangeSelection: handler => { handlers.selection = handler; return disposable(); },
			onDidAccept: handler => { handlers.accept = handler; return disposable(); },
			onDidHide: handler => { handlers.hide = handler; return disposable(); },
			show() { setImmediate(() => quickPickChoice === "accept" ? handlers.accept() : handlers.hide()); },
			hide() { if (handlers.hide) handlers.hide(); },
			dispose() {}
		};
	},
	showInformationMessage: async message => { messages.push(message); },
	showWarningMessage: async message => { messages.push(message); },
	showErrorMessage: async message => { messages.push(message); },
	showQuickPick: async () => undefined,
	showInputBox: async () => undefined,
	showOpenDialog: async () => undefined,
	showSaveDialog: async () => undefined,
	showTextDocument: async document => editorFor(document, 0),
	setStatusBarMessage: disposable,
	onDidChangeActiveTextEditor: event("activeEditor"),
	onDidChangeVisibleTextEditors: event("visibleEditors"),
	onDidChangeTextEditorSelection: event("selection")
});

Object.assign(vscode.workspace, {
	textDocuments: [],
	workspaceFolders: undefined,
	fs: { readFile: async () => { throw new Error("no files"); }, writeFile: async () => {}, stat: async () => { throw new Error("no files"); }, readDirectory: async () => [], createDirectory: async () => {} },
	findFiles: async () => [],
	asRelativePath: uri => uri.toString(),
	openTextDocument: async () => { throw new Error("no files"); },
	registerTextDocumentContentProvider: disposable,
	onDidChangeTextDocument: event("changeDocument"),
	onDidChangeConfiguration: event("configuration"),
	onDidCloseTextDocument: event("closeDocument"),
	onDidOpenTextDocument: event("openDocument")
});

// A text document with the offset helpers the format command uses.
function makeTextDocument(source, uri) {
	const document = makeDocument(source, { uri });
	const text = document.getText();
	document.uri = makeUri(`file:///${uri}`);
	document.positionAt = offset => {
		const before = text.slice(0, offset).split("\n");
		return new Position(before.length - 1, before[before.length - 1].length);
	};
	document.offsetAt = position => text.split("\n").slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
	return document;
}

const decorations = new Map();
function editorFor(document, line, character = 0) {
	const editor = {
		document,
		selection: new Selection(line, character),
		selections: [new Selection(line, character)],
		visibleRanges: [new vscode.Range(0, 0, document.lineCount - 1, 0)],
		viewColumn: 1,
		setDecorations(type, ranges) { decorations.set(type.key, { type, ranges }); },
		revealRange() {},
		edits: [],
		async edit(build) { build({ replace: (range, newText) => editor.edits.push({ range, newText }) }); return true; }
	};
	return editor;
}

async function showEditor(document, line, character = 0) {
	const editor = editorFor(document, line, character);
	vscode.window.activeTextEditor = editor;
	vscode.window.visibleTextEditors = [editor];
	if (!vscode.workspace.textDocuments.includes(document)) vscode.workspace.textDocuments.push(document);
	await fire("activeEditor", editor);
	await fire("visibleEditors", [editor]);
	await fire("selection", { textEditor: editor, selections: editor.selections });
	return editor;
}

const memento = () => {
	const values = new Map();
	return { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, update: async (key, value) => { values.set(key, value); }, keys: () => [...values.keys()], setKeysForSync() {} };
};
const context = {
	subscriptions: [],
	extensionUri: makeUri("file:///extension"),
	extensionPath: path.join(__dirname, ".."),
	asAbsolutePath: relative => path.join(__dirname, "..", relative),
	globalState: memento(),
	workspaceState: memento()
};

const machine = require("../src/MetaMachineMode");

async function waitFor(condition, description, timeoutMs = 3000) {
	const started = Date.now();
	while (!condition()) {
		if (Date.now() - started > timeoutMs) assert.fail(`Timed out: ${description}`);
		await new Promise(resolve => setTimeout(resolve, 20));
	}
}

const hoverText = hover => hover ? hover.contents.map(content => typeof content === "string" ? content : content.value).join("\n") : "";
const allHoverText = (document, position) => registered.hoverProviders.map(provider => hoverText(provider.provideHover(document, position))).filter(Boolean).join("\n");

test.before(() => {
	configurationValues.clear();
	require("../src/extension").activate(context);
});

test("activation registers every contributed command, once", () => {
	const contributed = packageJson.contributes.commands.map(command => command.command);
	assert.deepEqual(contributed.filter(id => !registered.commands.has(id)), [], "every command in package.json has a handler");
	for (const menu of Object.values(packageJson.contributes.menus || {})) {
		for (const item of menu) if (item.command) assert.ok(registered.commands.has(item.command), `menu command ${item.command} is registered`);
	}
	assert.ok(registered.hoverProviders.length >= 2, "Sense motion and macro hovers");
	assert.equal(registered.formattingProviders.length, 1, "one Format Document provider");
	assert.ok(context.subscriptions.length > 20);
});

test("Sense hovers a move with its distance and time, and a macro with its value", async () => {
	const document = makeTextDocument("G90 G17 G94\nG0 X0 Y0 Z0\nG1 X10. F100.\n#100=2.5 (DEPTH)\nG1 Z-#100", "hover.nc");
	await machine.setMachineMode(document, "mill");
	await showEditor(document, 2);
	const move = allHoverText(document, new Position(2, 1));
	assert.match(move, /KAIJU Sense - G1/);
	assert.match(move, /Path length:\*\* `10\.000`/);
	assert.match(move, /Estimated time:\*\* `6\.00 s`/, "100 mm/min over 10 mm is 6 seconds");
	assert.match(move, /F100\.000 \(per min\)/);
	const macro = allHoverText(document, new Position(4, 9));
	assert.match(macro, /#100/);
	assert.match(macro, /2\.5/, "the macro's value");
	assert.equal(allHoverText(document, new Position(3, 12)), "", "nothing inside a comment");
});

test("Sense's bottom bar follows the caret's modal state", async () => {
	const document = makeTextDocument("G90 G17 G94\nG0 X0 Y0 Z0\nG1 X10. F100.\nG91 G0 X1.", "status.nc");
	await machine.setMachineMode(document, "mill");
	const shown = () => statusBarItems.filter(item => item.visible).map(item => item.text).join(" | ");
	await showEditor(document, 2);
	assert.match(shown(), /G0?1\b/, `feed move at the caret: ${shown()}`);
	assert.match(shown(), /G90/);
	await showEditor(document, 3);
	assert.match(shown(), /G91/, `incremental after the caret moves: ${shown()}`);
	assert.match(shown(), /G0?0\b/);
});

test("N labels: GOTO jumps to its N block", async () => {
	const document = makeTextDocument("#1=0\nN10 #1=#1+1\nIF [#1 LT 3] GOTO10\nM30", "labels.nc");
	await showEditor(document, 2);
	const targets = registered.definitionProviders
		.map(provider => provider.provideDefinition(document, new Position(2, 16)))
		.flat()
		.filter(Boolean);
	assert.ok(targets.some(location => location.range.start.line === 1), "GOTO10 resolves to the N10 line");
});

test("tool changes get coloured marks in the editor", async () => {
	// Sense draws its own tool marks when Warpaint isn't compositing them.
	configurationValues.set("kaijuNC.warpaint.markerCompositor.enabled", false);
	try {
		const document = makeTextDocument("T1 M6\nG0 X0\nT2 M6\nG0 X1", "tools.nc");
		decorations.clear();
		await showEditor(document, 0);
		await waitFor(() => [...decorations.values()].filter(entry => entry.ranges.length).length >= 2, "tool marks drawn after the update delay");
		const marked = [...decorations.values()].filter(entry => entry.ranges.length);
		assert.deepEqual(marked.flatMap(entry => entry.ranges.map(item => (item.range || item).start.line)).sort(), [0, 1, 2, 3], "every line of each tool's range is marked");
	} finally {
		configurationValues.delete("kaijuNC.warpaint.markerCompositor.enabled");
	}
});

test("the Trace item reports the trace of the open program", async () => {
	const document = makeTextDocument("#1=0\nWHILE [#1 LT 3] DO1\n#1=#1+1\nEND1\nM30", "trace.nc");
	await showEditor(document, 0);
	const item = () => statusBarItems.find(candidate => /^KAIJU Trace:/.test(candidate.text));
	await waitFor(() => item() && item().text === "KAIJU Trace: ready", "the trace finishes and the item says so");
	assert.equal(item().visible, true);
	assert.match(item().tooltip, /completed \d+ execution steps/);
});

test("Format Document runs through the provider and the command", async () => {
	const document = makeTextDocument("G0 X1 Y2\nG1 X3 F100", "format.nc");
	const editor = await showEditor(document, 0);
	const edits = registered.formattingProviders[0].provideDocumentFormattingEdits(document);
	assert.equal(edits.length, 1);
	assert.match(edits[0].newText, /G00 X1\.000 Y2\.000/);
	await registered.commands.get("kaijuNC.formatDocument")();
	assert.equal(editor.edits.length, 1, "the command applies one whole-document edit");
	assert.match(editor.edits[0].newText, /G01 X3\.000 F100\.000/);
	quickPickChoice = "cancel";
	await registered.commands.get("kaijuNC.formatDocument")();
	assert.equal(editor.edits.length, 1, "cancelling the options changes nothing");
	quickPickChoice = "accept";
});
