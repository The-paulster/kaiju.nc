// A recording fake of the VS Code host, for tests that activate the real
// extension. It extends the minimal stub from helpers.js (each test file runs
// in its own process, so the extension is safe there). Tests script the user's
// answers through `host.ui`, read and write files through `host.files`, and
// see what the extension did through the recorded commands, providers, status
// bar items, decorations and messages.
const path = require("node:path");
const assert = require("node:assert/strict");
const { vscode, makeDocument } = require("./helpers");

class Position {
	constructor(line, character) { this.line = line; this.character = character; }
}

class Range {
	constructor(startLine, startCharacter, endLine, endCharacter) {
		if (startLine instanceof Position) {
			this.start = startLine;
			this.end = startCharacter;
		} else {
			this.start = new Position(startLine, startCharacter);
			this.end = new Position(endLine, endCharacter);
		}
	}
}

class Selection {
	constructor(anchorLine, anchorCharacter, activeLine, activeCharacter) {
		const anchor = anchorLine instanceof Position ? anchorLine : new Position(anchorLine, anchorCharacter);
		const active = anchorCharacter instanceof Position ? anchorCharacter : activeLine === undefined ? anchor : new Position(activeLine, activeCharacter);
		this.anchor = anchor; this.active = active; this.start = anchor; this.end = active;
		this.isEmpty = anchor.line === active.line && anchor.character === active.character;
	}
}

function makeUri(text) {
	const filePath = text.replace(/^file:\/\//, "");
	return { toString: () => text, fsPath: filePath, path: filePath, scheme: text.split(":")[0] || "file", with: () => makeUri(text) };
}

// A glob such as ".kaiju/machines/*.kaiju-machine.json" as a regular expression.
function globToRegExp(glob) {
	const escaped = glob.split("*").map(part => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*");
	return new RegExp(`(^|/)${escaped}$`);
}

function installFakeHost() {
	const listeners = new Map();
	const listenersFor = name => listeners.get(name) || listeners.set(name, []).get(name);
	const event = name => listener => {
		listenersFor(name).push(listener);
		return { dispose: () => listenersFor(name).splice(listenersFor(name).indexOf(listener), 1) };
	};
	const disposable = () => ({ dispose() {} });

	const host = {
		registered: { commands: new Map(), hoverProviders: [], definitionProviders: [], symbolProviders: [], formattingProviders: [] },
		statusBarItems: [],
		decorations: new Map(),
		messages: [],
		statusMessages: [],
		executed: [],
		files: new Map(),
		clipboard: { text: "" },
		// Scripted answers. Each receives what the extension showed and returns
		// the user's choice (undefined is Escape).
		ui: {
			quickPick: () => undefined,
			inputBox: () => undefined,
			message: () => undefined,
			openDialog: () => undefined,
			saveDialog: () => undefined,
			formatOptions: "accept"
		},
		fire: (name, value) => Promise.all(listenersFor(name).map(listener => listener(value))),
		makeUri,
		Position,
		Selection
	};

	const showMessage = kind => async (message, ...rest) => {
		host.messages.push({ kind, message, rest });
		return host.ui.message(kind, message, ...rest);
	};

	Object.assign(vscode, {
		Position,
		Range,
		Selection,
		Hover: class Hover { constructor(contents, range) { this.contents = Array.isArray(contents) ? contents : [contents]; this.range = range; } },
		Location: class Location { constructor(uri, range) { this.uri = uri; this.range = range; } },
		DocumentSymbol: class DocumentSymbol { constructor(name, detail, kind, range, selectionRange) { Object.assign(this, { name, detail, kind, range, selectionRange, children: [] }); } },
		SymbolKind: { Module: 1, Key: 19 },
		TextEdit: { replace: (range, newText) => ({ range, newText }) },
		ViewColumn: { Active: -1, Beside: -2, One: 1 },
		StatusBarAlignment: { Left: 1, Right: 2 },
		DecorationRangeBehavior: { ClosedClosed: 1 },
		OverviewRulerLane: { Left: 1, Center: 2 },
		TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
		ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
		Uri: {
			parse: makeUri,
			file: file => makeUri(`file://${file}`),
			from: parts => makeUri(`${parts.scheme}:${parts.path || ""}`),
			joinPath: (base, ...parts) => {
				const [, scheme, rest] = base.toString().match(/^([a-z][a-z0-9+.-]*:\/\/)?(.*)$/i);
				return makeUri(`${scheme || ""}${path.posix.join(rest, ...parts)}`);
			}
		},
		env: { ...vscode.env, clipboard: { readText: async () => host.clipboard.text, writeText: async text => { host.clipboard.text = text; } } },
		commands: {
			registerCommand(id, handler) {
				assert.ok(!host.registered.commands.has(id), `${id} is registered once`);
				host.registered.commands.set(id, handler);
				return { dispose: () => host.registered.commands.delete(id) };
			},
			async executeCommand(id, ...args) {
				host.executed.push({ id, args });
				return host.registered.commands.has(id) ? host.registered.commands.get(id)(...args) : undefined;
			}
		},
		languages: {
			registerHoverProvider: (selector, provider) => { host.registered.hoverProviders.push(provider); return disposable(); },
			registerDefinitionProvider: (selector, provider) => { host.registered.definitionProviders.push(provider); return disposable(); },
			registerDocumentSymbolProvider: (selector, provider) => {
				host.registered.symbolProviders.push(provider);
				return { dispose: () => host.registered.symbolProviders.splice(host.registered.symbolProviders.indexOf(provider), 1) };
			},
			registerDocumentFormattingEditProvider: (selector, provider) => { host.registered.formattingProviders.push(provider); return disposable(); },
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
			host.statusBarItems.push(item);
			return item;
		},
		createTextEditorDecorationType: options => ({ key: `decoration-${host.decorations.size}-${Math.random()}`, options, dispose() {} }),
		createOutputChannel: () => ({ appendLine() {}, append() {}, show() {}, clear() {}, dispose() {} }),
		createWebviewPanel: () => { throw new Error("This fake host has no webview panels."); },
		registerWebviewViewProvider: disposable,
		createQuickPick() {
			const handlers = {};
			return {
				items: [], selectedItems: [],
				onDidChangeSelection: handler => { handlers.selection = handler; return disposable(); },
				onDidAccept: handler => { handlers.accept = handler; return disposable(); },
				onDidHide: handler => { handlers.hide = handler; return disposable(); },
				show() { setImmediate(() => host.ui.formatOptions === "accept" ? handlers.accept() : handlers.hide()); },
				hide() { if (handlers.hide) handlers.hide(); },
				dispose() {}
			};
		},
		showInformationMessage: showMessage("information"),
		showWarningMessage: showMessage("warning"),
		showErrorMessage: showMessage("error"),
		showQuickPick: async (items, options) => host.ui.quickPick(await items, options),
		showInputBox: async options => host.ui.inputBox(options),
		showOpenDialog: async options => host.ui.openDialog(options),
		showSaveDialog: async options => host.ui.saveDialog(options),
		showTextDocument: async document => host.editorFor(document, 0),
		setStatusBarMessage: message => { host.statusMessages.push(message); return disposable(); },
		onDidChangeActiveTextEditor: event("activeEditor"),
		onDidChangeVisibleTextEditors: event("visibleEditors"),
		onDidChangeTextEditorSelection: event("selection")
	});

	// Like VS Code, a settings write fires onDidChangeConfiguration.
	const baseGetConfiguration = vscode.workspace.getConfiguration;
	const configurationEvent = changedKey => ({ affectsConfiguration: name => changedKey === name || changedKey.startsWith(`${name}.`) || name.startsWith(`${changedKey}.`) });

	Object.assign(vscode.workspace, {
		getConfiguration(section, scope) {
			const config = baseGetConfiguration(section, scope);
			return {
				...config,
				async update(key, value, target) {
					await config.update(key, value, target);
					await host.fire("configuration", configurationEvent(section ? `${section}.${key}` : key));
				}
			};
		},
		textDocuments: [],
		workspaceFolders: undefined,
		fs: {
			readFile: async uri => {
				if (!host.files.has(uri.toString())) throw new Error(`No such file: ${uri.toString()}`);
				return new TextEncoder().encode(host.files.get(uri.toString()));
			},
			writeFile: async (uri, bytes) => { host.files.set(uri.toString(), Buffer.from(bytes).toString("utf8")); },
			stat: async uri => { if (!host.files.has(uri.toString())) throw new Error(`No such file: ${uri.toString()}`); return { type: 1 }; },
			readDirectory: async () => [],
			createDirectory: async () => {}
		},
		findFiles: async glob => [...host.files.keys()].filter(file => globToRegExp(glob).test(file)).map(makeUri),
		asRelativePath: uri => {
			const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
			const text = uri.toString();
			return folder && text.startsWith(`${folder.uri.toString()}/`) ? text.slice(folder.uri.toString().length + 1) : text;
		},
		openTextDocument: async () => { throw new Error("This fake host opens no files."); },
		registerTextDocumentContentProvider: disposable,
		onDidChangeTextDocument: event("changeDocument"),
		onDidChangeConfiguration: event("configuration"),
		onDidCloseTextDocument: event("closeDocument"),
		onDidSaveTextDocument: event("saveDocument"),
		onDidOpenTextDocument: event("openDocument")
	});

	// A text document with the offset helpers the format command uses.
	host.makeTextDocument = (source, name) => {
		const document = makeDocument(source, { uri: name });
		const text = document.getText();
		document.uri = makeUri(`file:///${name}`);
		document.positionAt = offset => {
			const before = text.slice(0, offset).split("\n");
			return new Position(before.length - 1, before[before.length - 1].length);
		};
		document.offsetAt = position => text.split("\n").slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
		return document;
	};

	host.editorFor = (document, line, character = 0) => {
		const editor = {
			document,
			selections: [new Selection(line, character)],
			get selection() { return this.selections[0]; },
			set selection(selection) { this.selections = [selection]; },
			visibleRanges: [new vscode.Range(0, 0, document.lineCount - 1, 0)],
			viewColumn: 1,
			setDecorations(type, ranges) { host.decorations.set(type.key, { type, ranges }); },
			revealRange() {},
			edits: [],
			async edit(build) { build({ replace: (range, newText) => editor.edits.push({ range, newText }) }); return true; }
		};
		return editor;
	};

	host.showEditor = async (document, line = 0, character = 0) => {
		const editor = host.editorFor(document, line, character);
		vscode.window.activeTextEditor = editor;
		vscode.window.visibleTextEditors = [editor];
		if (!vscode.workspace.textDocuments.includes(document)) vscode.workspace.textDocuments.push(document);
		await host.fire("activeEditor", editor);
		await host.fire("visibleEditors", [editor]);
		await host.fire("selection", { textEditor: editor, selections: editor.selections });
		return editor;
	};

	host.setWorkspaceFolder = folder => {
		vscode.workspace.workspaceFolders = folder ? [{ uri: makeUri(`file://${folder}`), name: path.posix.basename(folder), index: 0 }] : undefined;
	};

	// Only a failing test waits this long; a slow machine with coverage on needs more than a few seconds.
	host.waitFor = async (condition, description, timeoutMs = 15000) => {
		const started = Date.now();
		while (!condition()) {
			if (Date.now() - started > timeoutMs) assert.fail(`Timed out: ${description}`);
			await new Promise(resolve => setTimeout(resolve, 20));
		}
	};

	const memento = () => {
		const values = new Map();
		return { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, update: async (key, value) => { values.set(key, value); }, keys: () => [...values.keys()], setKeysForSync() {} };
	};
	host.context = {
		subscriptions: [],
		extensionUri: makeUri("file:///extension"),
		extensionPath: path.join(__dirname, ".."),
		asAbsolutePath: relative => path.join(__dirname, "..", relative),
		globalState: memento(),
		workspaceState: memento()
	};

	host.activate = () => require("../src/extension").activate(host.context);
	return host;
}

module.exports = { installFakeHost };
