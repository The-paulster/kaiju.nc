// Records every text a user can read from KAIJU.NC, as one map from a surface
// name to its exact text. compare-english.js compares two of these maps, so a
// translation (or anything else) that changes one English character shows.
// languages.test.js reads one made in a made-up language. It activates the real extension against the
// recording fake host and drives every shipped example through it: the
// contributed manifest, Sense hovers on every word, the bottom-bar items on
// every line, editor decorations, Alert diagnostics, the Decomposition output,
// and the HTML of every webview page.
//
// Run in its own process (it installs the fake host). `quick` hovers each
// different word of a program once and leaves the Codex out.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { configurationValues, localizedManifest } = require("../helpers");
const { installFakeHost } = require("../fake-vscode-host");

const root = path.resolve(__dirname, "../..");
const examplesDirectory = path.join(root, "examples");

// Each render takes a fresh random nonce; it is not text a user reads.
// The checkout's own folder is masked too, so the capture is the same wherever
// the repository lives.
const normalize = text => String(text)
	.replace(/\r\n/g, "\n")
	// In JSON a Windows path has its backslashes doubled.
	.split(JSON.stringify(root).slice(1, -1)).join("<repo>")
	.split(root).join("<repo>")
	.replace(/nonce-[A-Za-z0-9_+/=-]+/g, "nonce-N")
	.replace(/nonce="[A-Za-z0-9_+/=-]+"/g, 'nonce="N"')
	.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, "TIMESTAMP");

function loadPrivate(relativePath, name) {
	const filename = path.join(root, relativePath);
	const loaded = new Module(filename, module);
	loaded.filename = filename;
	loaded.paths = Module._nodeModulePaths(path.dirname(filename));
	loaded._compile(`${fs.readFileSync(filename, "utf8")}\nmodule.exports.__captured = ${name};`, filename);
	return loaded.exports.__captured;
}

// The user-facing manifest, with its %keys% filled as VS Code fills them.
function resolvedManifest() {
	const { displayName, description, contributes } = localizedManifest();
	return { displayName, description, contributes };
}

const hoverText = hover => hover
	? hover.contents.map(content => typeof content === "string" ? content : content.value).join("\n")
	: "";

const wordStarts = text => [...text.matchAll(/[A-Za-z#@%\[\]<(]+|[0-9.]+/g)].map(match => match.index);

function describeDecorations(host) {
	const lines = [];
	for (const { type, ranges } of host.decorations.values()) {
		for (const range of ranges || []) {
			if (!range || !range.range) continue;
			const options = range.renderOptions || {};
			const parts = [options.after && options.after.contentText, options.before && options.before.contentText, range.hoverMessage && (range.hoverMessage.value ?? range.hoverMessage)]
				.filter(Boolean).map(String);
			if (parts.length) lines.push(`${range.range.start.line}: ${parts.join(" | ")}`);
		}
		const options = type.options || {};
		const static_ = [options.after && options.after.contentText, options.before && options.before.contentText].filter(Boolean);
		if (static_.length) lines.push(`type: ${static_.join(" | ")}`);
	}
	return lines.sort().join("\n");
}

function statusText(host) {
	return host.statusBarItems.filter(item => item.visible)
		.map(item => [item.text, item.tooltip && (item.tooltip.value ?? item.tooltip), item.command && (item.command.title || "")].filter(Boolean).join(" ¦ "))
		.join("\n");
}

async function capture({ quick = false } = {}) {
	const surfaces = {};
	const record = (name, text) => { surfaces[name] = normalize(text); };

	record("manifest", JSON.stringify(resolvedManifest(), null, 1));

	configurationValues.clear();
	const host = installFakeHost();
	const vscode = require("vscode");
	const views = new Map();
	vscode.window.registerWebviewViewProvider = (id, provider) => { views.set(id, provider); return { dispose() {} }; };
	host.activate();
	const machine = require("../../src/MetaMachineMode");
	const { updateDiagnostics } = require("../../src/kaijuAlert/diagnostics");
	const { decomposeDocument } = require("../../src/kaijuDecomposition");
	const { getChronobladeOptions } = require("../../src/kaijuChronoblade/options");
	const { inspectOrphanMacros } = require("../../src/kaijuOrphanKiller");
	const { buildNMap } = require("../../src/kaijuNMap/model");
	const renderVision = loadPrivate("src/kaijuVision/webview.js", "renderVisionHtml");
	const renderChronoblade = loadPrivate("src/kaijuChronoblade/webview.js", "renderChronobladeHtml");
	const renderChronobladeUnavailable = loadPrivate("src/kaijuChronoblade/webview.js", "renderProfileUnavailableHtml");
	const renderOrphan = loadPrivate("src/kaijuOrphanKiller/index.js", "renderOrphanHtml");

	const contracts = require("../example-contracts");
	for (const item of contracts.cases) {
		const file = path.join(examplesDirectory, item.file);
		const source = fs.readFileSync(file, "utf8");
		const document = host.makeTextDocument(source, item.file);
		if (item.ownMachine) { document.uri = host.makeUri(`file://${file}`); document.fileName = file; }
		await contracts.configureExample(document, item);
		const name = item.file;

		let diagnostics = [];
		updateDiagnostics(document, { set(_uri, values) { diagnostics = values; }, delete() {} });
		record(`${name}/diagnostics`, diagnostics.map(d => `${d.range.start.line}:${d.range.start.character} [${d.severity}] ${d.source || ""}: ${d.message}`).join("\n"));

		// Let the passive Trace finish first: Sense reads it, and a half-run
		// trace would make the capture depend on timing.
		await host.showEditor(document, 0, 0);
		await host.waitFor(() => !host.statusBarItems.some(item => item.visible && /KAIJU Trace: running/.test(item.text)), `${name} trace settles`, 20000);
		const hovers = [], statuses = [], hovered = new Set();
		let lastStatus;
		for (let line = 0; line < document.lineCount; line++) {
			const text = document.lineAt(line).text;
			await host.showEditor(document, line, 0);
			await new Promise(resolve => setTimeout(resolve, 0));
			await new Promise(resolve => setTimeout(resolve, 0));
			const status = statusText(host);
			if (status !== lastStatus) statuses.push(`${line}: ${status}`);
			lastStatus = status;
			for (const character of wordStarts(text)) {
				const word = /^(?:[A-Za-z#@%[\]<(]+[-0-9.]*|[0-9.]+)/.exec(text.slice(character))?.[0];
				if (quick && hovered.has(word)) continue;
				hovered.add(word);
				const position = new host.Position(line, character);
				const shown = host.registered.hoverProviders.map(provider => hoverText(provider.provideHover(document, position))).filter(Boolean);
				if (shown.length) hovers.push(`@${line}:${character}\n${shown.join("\n---\n")}`);
			}
		}
		record(`${name}/hovers`, hovers.join("\n\n"));
		record(`${name}/statusBar`, statuses.join("\n"));
		record(`${name}/decorations`, describeDecorations(host));

		const decomposed = await decomposeDocument(document, { promptForUnknownMacros: false });
		record(`${name}/decomposition`, [decomposed.text, ...(decomposed.warnings || [])].join("\n"));

		const { trace, vision, chronoblade, options } = contracts.analyzeExample(document, item);
		const visionOptions = { ...options, renderer: "canvas" };
		record(`${name}/vision`, renderVision(document, "whole", visionOptions, vision));
		record(`${name}/visionPlayback`, renderVision(document, "whole", { ...visionOptions, playbackAutoStart: true }, { ...vision, executionTrace: trace }));
		record(`${name}/chronoblade`, renderChronoblade({ ...getChronobladeOptions(document), timingProfiles: [] }, chronoblade));
		record(`${name}/orphanKiller`, renderOrphan(document, inspectOrphanMacros(document), true));
		record(`${name}/nMap`, JSON.stringify(buildNMap(document, trace), null, 1));
	}

	record("chronoblade/unavailable", renderChronobladeUnavailable("The machine file could not be read."));
	record("vision/unavailable", loadPrivate("src/kaijuVision/webview.js", "renderProfileUnavailableHtml")("The machine file could not be read."));
	record("nMap/page", require("../../src/kaijuNMap/page").renderNMapHtml("N"));
	record("macroHistory/page", require("../../src/kaijuSense/macroHistory").renderMacroHistoryHtml("N"));
	record("coil/page", require("../../src/kaijuCoil/page").renderCoilHtml("N"));
	const settings = require("../../src/kaijuSettings");
	record("settings/page", settings.renderSettingsHtml(settings.getPageData()));
	const { renderMachineProfilesHtml } = require("../../src/kaijuMachineMode/machineProfileEditor");
	const profiles = machine.getMachineProfiles();
	record("machineProfiles/page", renderMachineProfilesHtml({ profiles, dialects: [], currentId: profiles[0] && profiles[0].id, defaultId: profiles[0] && profiles[0].id }));
	const fileSettings = { renderFileSettingsHtml: loadPrivate("src/kaijuFileSettings/index.js", "renderFileSettingsHtml") };
	record("fileSettings/page", fileSettings.renderFileSettingsHtml({ file: "example.nc", version: 1, capturedAt: "now",
		machine: { machineModeSource: "inferred", profile: { id: "mill" }, motionOptions: { workOffsets: { G54: { x: 0 } } } },
		program: { selection: {}, workOffsets: { G54: { x: 0 } } },
		features: { Vision: { saved: { showLabels: false }, effective: { showLabels: false } } },
		configuration: [{ key: "kaijuNC.test", value: 1, source: "User", layers: [{ source: "Default", value: true }, { source: "User", value: 1 }] }] }));

	// Every command run once with the user pressing Escape at every prompt:
	// the messages, quick-pick items and input-box prompts it shows.
	host.ui.quickPick = (items, options) => { host.messages.push({ kind: "quickPick", message: JSON.stringify({ items, options }) }); return undefined; };
	host.ui.inputBox = options => { host.messages.push({ kind: "inputBox", message: JSON.stringify(options) }); return undefined; };
	host.ui.formatOptions = "hide";
	// A stand-in panel, so commands that open a page record its title and HTML.
	const noop = () => ({ dispose() {} });
	vscode.window.createWebviewPanel = (viewType, title) => {
		const webview = { html: "", cspSource: "vscode-resource:", options: {}, asWebviewUri: uri => uri, onDidReceiveMessage: noop, postMessage: async message => { host.messages.push({ kind: "postMessage", message: JSON.stringify(message) }); return true; } };
		const panel = { viewType, title, webview, visible: true, active: true, viewColumn: 1, reveal() {}, dispose() {}, onDidDispose: noop, onDidChangeViewState: noop };
		host.messages.push({ kind: "panel", message: title, panel });
		return panel;
	};
	const sample = host.makeTextDocument(fs.readFileSync(path.join(examplesDirectory, "07-showcase.nc"), "utf8"), "07-showcase.nc");
	await machine.setMachineMode(sample, "mill");
	for (const id of [...host.registered.commands.keys()].sort()) {
		await host.showEditor(sample, 12, 0);
		host.messages.length = 0;
		let outcome = "";
		try {
			await Promise.race([host.registered.commands.get(id)(), new Promise(resolve => setTimeout(resolve, 200))]);
		} catch (error) {
			// The fake host cannot open panels or files; the error text is ours, not the user's.
			outcome = /This fake host/.test(error.message) ? "(needs a real host)" : `threw: ${error.message}`;
		}
		const shown = host.messages.map(message => message.panel
			? `panel: ${message.panel.title}\n${message.panel.webview.html}`
			: `${message.kind}: ${message.message}${message.rest && message.rest.length ? ` ${JSON.stringify(message.rest)}` : ""}`);
		record(`command/${id}`, [outcome, ...shown].join("\n"));
	}
	// A view has followed the cursor once it has said nothing new for a while.
	const settle = async sent => {
		for (let quiet = 0, count = sent.length; quiet < (quick ? 200 : 600); quiet += 25) {
			await new Promise(resolve => setTimeout(resolve, 25));
			if (sent.length !== count) { count = sent.length; quiet = 0; }
		}
	};
	// The sidebar views (Coil, Macro History), resolved beside an open program:
	// their page and every message the extension sends it.
	for (const [id, provider] of [...views.entries()].sort()) {
		await host.showEditor(sample, 20, 0);
		const sent = [];
		const listeners = [];
		const webview = { html: "", options: {}, cspSource: "vscode-resource:", asWebviewUri: uri => uri,
			onDidReceiveMessage: listener => { listeners.push(listener); return { dispose() {} }; },
			postMessage: async message => { sent.push(JSON.stringify(message)); return true; } };
		const view = { webview, visible: true, show() {}, onDidDispose: () => ({ dispose() {} }), onDidChangeVisibility: () => ({ dispose() {} }) };
		try {
			await provider.resolveWebviewView(view, {}, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
			for (const listener of listeners) await listener({ type: "ready" });
			// A plain line and every arc, each given time for the view to follow.
			const lines = [20, ...Array.from({ length: sample.lineCount }, (_, line) => line).filter(line => /G0?[23](?!\d)/.test(sample.lineAt(line).text))];
			for (const line of lines) {
				await host.showEditor(sample, line, 0);
				await settle(sent);
			}
		} catch (error) { sent.push(`threw: ${error.message}`); }
		record(`view/${id}`, [webview.html, ...sent].join("\n"));
	}

	// The packaged Codex pages are shown as they are written.
	if (quick) return surfaces;
	const codexDirectory = path.join(root, "codex");
	const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
		entry.isDirectory() ? walk(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
	for (const file of walk(codexDirectory).sort()) record(`codex/${path.relative(codexDirectory, file).split(path.sep).join("/")}`, fs.readFileSync(file, "utf8"));
	return surfaces;
}

// node test/l10n/capture.js <file>: writes the English capture as JSON, for compare-english.js.
if (require.main === module) capture().then(surfaces => {
	fs.writeFileSync(process.argv[2], JSON.stringify(surfaces));
	process.exit();
}, error => { console.error(error); process.exit(1); });

module.exports = { capture };
