const Module = require("module");
const { EventEmitter: NodeEventEmitter } = require("events");

const configurationValues = new Map();
const vscode = {
	EventEmitter: class EventEmitter {
		constructor() {
			this.emitter = new NodeEventEmitter();
			this.event = listener => {
				this.emitter.on("event", listener);
				return { dispose: () => this.emitter.off("event", listener) };
			};
		}
		fire(value) { this.emitter.emit("event", value); }
		dispose() { this.emitter.removeAllListeners(); }
	},
	Uri: {
		file: fsPath => ({ scheme: "file", fsPath, toString: () => `file:///${fsPath.replace(/\\/g, "/")}` })
	},
	ConfigurationTarget: { Global: 1 },
	DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
	Range: class Range {
		constructor(startLine, startCharacter, endLine, endCharacter) {
			this.start = { line: startLine, character: startCharacter };
			this.end = { line: endLine, character: endCharacter };
		}
	},
	Diagnostic: class Diagnostic {
		constructor(range, message, severity) {
			this.range = range;
			this.message = message;
			this.severity = severity;
		}
	},
	workspace: {
		getConfiguration(section) {
			return {
				// Like VS Code, getConfiguration() without a section reads full keys.
				get(key, fallback) {
					const fullKey = section ? `${section}.${key}` : key;
					return configurationValues.has(fullKey) ? configurationValues.get(fullKey) : fallback;
				},
				async update(key, value) { configurationValues.set(section ? `${section}.${key}` : key, value); }
			};
		}
	},
	window: {
		showInputBox: async () => undefined,
		onDidChangeActiveTextEditor: () => ({ dispose() {} })
	},
	ThemeColor: class ThemeColor {
		constructor(id) { this.id = id; }
	},
	MarkdownString: class MarkdownString {
		constructor(value = "", supportThemeIcons = false) { this.value = value; this.supportThemeIcons = supportThemeIcons; }
		appendMarkdown(text) { this.value += text; return this; }
	},
	QuickPickItemKind: { Separator: -1, Default: 0 }
};

const originalLoad = Module._load;
if (!global.__kaijuVscodeStubInstalled) {
	Module._load = function loadWithVscodeStub(request, parent, isMain) {
		return request === "vscode" ? vscode : originalLoad(request, parent, isMain);
	};
	global.__kaijuVscodeStubInstalled = true;
}

function makeDocument(source, options = {}) {
	const lines = String(source).replace(/^\n|\n$/g, "").split(/\r?\n/);
	const uriText = options.uri || "test.nc";
	return {
		languageId: "gcode",
		version: options.version || 1,
		fileName: options.fileName || uriText,
		uri: options.fsPath ? vscode.Uri.file(options.fsPath) : { toString: () => uriText },
		lineCount: lines.length,
		// Like VS Code, reject lines outside the document so off-by-one reads
		// fail in tests instead of silently returning nothing.
		lineAt(index) {
			const line = typeof index === "number" ? index : index && index.line;
			if (!Number.isInteger(line) || line < 0 || line >= lines.length) {
				throw new RangeError(`Illegal value for \`line\`: ${index}`);
			}
			return { lineNumber: line, text: lines[line], isEmptyOrWhitespace: !/\S/.test(lines[line]) };
		},
		getText(range) {
			if (!range) return lines.join("\n");
			const startLine = range.start.line, endLine = range.end.line;
			const selected = lines.slice(startLine, endLine + 1);
			if (!selected.length) return "";
			selected[selected.length - 1] = selected[selected.length - 1].slice(0, startLine === endLine ? range.end.character : range.end.character);
			selected[0] = selected[0].slice(range.start.character);
			return selected.join("\n");
		}
	};
}

module.exports = { configurationValues, makeDocument, vscode };
