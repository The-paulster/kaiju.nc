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
	QuickPickItemKind: { Separator: -1, Default: 0 },
	// VS Code in English: no bundle is loaded, so l10n.t returns the English
	// message itself, filled in exactly as VS Code's format2 does it.
	env: { language: "en" },
	l10n: { bundle: undefined, uri: undefined, t: l10nT }
};

function l10nFormat(template, values) {
	if (Object.keys(values).length === 0) return template;
	return template.replace(/{([^}]+)}/g, (match, group) => values[group] ?? match);
}

// The loaded bundle, as VS Code's l10n.t reads it: its translation of the
// English key, or the English when it has none.
function l10nLookup(message) {
	const bundle = vscode.l10n.bundle;
	const entry = bundle && Object.hasOwn(bundle, message) ? bundle[message] : undefined;
	return typeof entry === "string" ? entry : entry && typeof entry.message === "string" ? entry.message : message;
}

function l10nT(...params) {
	if (typeof params[0] === "string") {
		const message = params.shift();
		const args = !params || typeof params[0] !== "object" || params[0] === null ? params : params[0];
		return l10nFormat(l10nLookup(message), args ?? {});
	}
	const { message, args } = params[0];
	return l10nFormat(l10nLookup(message), args ?? {});
}

// Shows the extension as VS Code would in another display language: the
// runtime bundle loaded (l10n/bundle.l10n.<language>.json) and env.language
// set, so package.nls.<language>.json readers follow too. Call before the
// extension's modules load.
function useLanguage(language, bundle) {
	vscode.env.language = language;
	vscode.l10n.bundle = bundle;
}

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

// package.json as VS Code shows it in English: each "%key%" value filled from
// package.nls.json. Read this, not package.json, for words a user sees.
function localizedManifest() {
	const fs = require("fs");
	const path = require("path");
	const root = path.join(__dirname, "..");
	const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
	const nlsPath = path.join(root, "package.nls.json");
	const nls = fs.existsSync(nlsPath) ? JSON.parse(fs.readFileSync(nlsPath, "utf8")) : {};
	const fill = value => {
		if (typeof value === "string") {
			const match = /^%(.+)%$/.exec(value);
			if (!match || !Object.hasOwn(nls, match[1])) return value;
			return typeof nls[match[1]] === "string" ? nls[match[1]] : nls[match[1]].message;
		}
		if (Array.isArray(value)) return value.map(fill);
		if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item)]));
		return value;
	};
	return fill(manifest);
}

module.exports = { configurationValues, makeDocument, vscode, localizedManifest, useLanguage };
