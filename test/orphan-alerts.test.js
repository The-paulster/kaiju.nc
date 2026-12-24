const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument, configurationValues } = require("./helpers");
const { updateDiagnostics, registerDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { registerKaijuQuickToggles } = require("../src/kaijuQuickToggles");
const { initializeAlertState, setOrphanAlertOverride } = require("../src/kaijuAlert/state");
const { getOrphanAlertsEnabled } = require("../src/kaijuAlert/options");
const { inspectOrphanMacros } = require("../src/kaijuOrphanKiller");

function cautions(document) {
	let result;
	updateDiagnostics(document, { set(uri, value) { result = value; }, delete() {} });
	return result.filter(item => item.code === "orphanMacro");
}

test("orphan cautions show one yellow first-use range per undefined macro with off instructions", () => {
	const document = makeDocument("G1 X#199 Y#198 Z#199\nG1 X#198\n#190 = 2.\nG1 X#100\n#100 = 1.\n(#197)\n<#196>\nG1 X#1001");
	const warnings = cautions(document);
	assert.equal(warnings.length, 2);
	assert.deepEqual(warnings.map(item => document.lineAt(item.range.start.line).text.slice(item.range.start.character, item.range.end.character)), ["#198", "#199"]);
	for (const item of warnings) {
		assert.equal(item.severity, vscode.DiagnosticSeverity.Warning);
		assert.equal(item.range.start.line, 0);
		assert.match(item.message, /calling program or the controller/);
		assert.match(item.message, /Turn off via KAIJU Quick Toggles > Orphan alerts/);
		assert.match(item.message, /Settings/);
	}
});

test("orphan cautions respect the shared ignore list and resolve defined aliases", () => {
	configurationValues.set("kaijuNC.orphanKiller.ignoredMacros", "199,1001-");
	try {
		assert.equal(cautions(makeDocument("#140 = 0.2 (FINISH ALLOWANCE)\nG1 X#finish_allowance Y#199")).length, 0);
	} finally { configurationValues.delete("kaijuNC.orphanKiller.ignoredMacros"); }
});

test("orphan checks accept the same header declarations as Alias regardless of heading", () => {
	const document = makeDocument([
		"<C18-528-19T>",
		"(----------operator setup----------)",
		"(#100 = input start thickness)",
		"(#101 = input start diameter)",
		"(#103 = gaikei tool use counter)",
		"(#104 = tanmen tool use counter)",
		"(----cutting conditions [TANMEN]----)",
		"#131 = 0.80 (min feed)",
		"(--shadow register/maths/switches--)",
		"(#160 shadow start thickness)",
		"(#161 = shadow start diameter)",
		"(#198)",
		"M86 (close door)",
		"(#199 = too late for Alias)",
		"IF [#100 GT 24.50] GOTO 182",
		"IF [#input_start_diameter LT 530.00] GOTO 182",
		"IF [#gaikei_tool_use_counter GT 10] GOTO 182",
		"IF [#160 GT #shadow_start_diameter] GOTO 182",
		"IF [#198 GT #199] GOTO 182",
		"N182 M30"
	].join("\n"));
	const warnings = cautions(document);
	assert.deepEqual(warnings.map(item => document.lineAt(item.range.start.line).text.slice(item.range.start.character, item.range.end.character)), ["#198", "#199"]);
	const report = inspectOrphanMacros(document);
	assert.deepEqual(report.undefinedUses.map(item => item.macro), ["#198", "#199"]);
	assert.deepEqual(report.unusedDefinitions.map(item => item.macro), ["#131"]);
});

test("a header default without a name counts as a declaration", () => {
	for (const label of ["#199 [@3.000]", "#199 {3.000}"]) {
		const document = makeDocument(`(${label})\nG1 X#199 Y#198`);
		assert.deepEqual(inspectOrphanMacros(document).undefinedUses.map(item => item.macro), ["#198"], label);
		assert.equal(cautions(document).length, 1, label);
	}
	assert.equal(cautions(makeDocument("G1 X#199\n(#199 [@3.000])")).length, 1, "only in the header");
	assert.equal(cautions(makeDocument("(#199 [mm])\nG1 X#199")).length, 1, "a unit isn't a default");
});

test("orphan toggle persists per file, refreshes diagnostics immediately and follows Settings for other files", async () => {
	const saved = new Map();
	const context = { subscriptions: [], workspaceState: {
		get(key, fallback) { return saved.get(key) ?? fallback; },
		async update(key, value) { saved.set(key, value); }
	} };
	const commands = new Map(), contexts = new Map(), diagnostics = new Map();
	const first = makeDocument("G1 X#199", { uri: "first.nc" });
	const second = makeDocument("G1 X#199", { uri: "second.nc" });
	const configListeners = [], editorListeners = [];
	const disposable = () => ({ dispose() {} });
	vscode.commands = {
		registerCommand(name, handler) { commands.set(name, handler); return disposable(); },
		async executeCommand(command, name, value) { if (command === "setContext") contexts.set(name, value); }
	};
	vscode.languages = { createDiagnosticCollection() { return {
		set(uri, value) { diagnostics.set(uri.toString(), value.filter(item => item.code === "orphanMacro")); },
		delete() {}, dispose() {}
	}; } };
	vscode.window.activeTextEditor = { document: first };
	vscode.window.visibleTextEditors = [{ document: first }, { document: second }];
	vscode.window.onDidChangeActiveTextEditor = handler => { editorListeners.push(handler); return disposable(); };
	vscode.window.showInformationMessage = () => assert.fail("Orphan toggle must not show a popup");
	vscode.workspace.onDidChangeConfiguration = handler => { configListeners.push(handler); return disposable(); };
	vscode.workspace.onDidChangeTextDocument = disposable;
	vscode.workspace.onDidOpenTextDocument = disposable;
	vscode.workspace.onDidCloseTextDocument = disposable;
	registerDiagnostics(context);
	registerKaijuQuickToggles(context);
	const key = "kaijuNC.alerts.orphanAlerts.enabled";
	const contextKey = "kaijuNC.quickToggle.orphanAlertsEnabled";
	try {
		assert.equal(diagnostics.get("first.nc").length, 1);
		await commands.get("kaijuNC.quickToggle.orphanAlertsOn")();
		assert.equal(diagnostics.get("first.nc").length, 0);
		assert.equal(contexts.get(contextKey), false);
		assert.equal(configurationValues.has(key), false, "File toggle must not write global Settings");
		initializeAlertState(context); // Reload the saved state as after activation.
		assert.equal(getOrphanAlertsEnabled(first), false);
		assert.equal(getOrphanAlertsEnabled(second), true);
		vscode.window.activeTextEditor = { document: second };
		for (const handler of editorListeners) handler(vscode.window.activeTextEditor);
		assert.equal(contexts.get(contextKey), true);
		configurationValues.set(key, false);
		for (const handler of configListeners) handler({ affectsConfiguration: name => name === key || name === "kaijuNC.alerts" });
		assert.equal(diagnostics.get("second.nc").length, 0);
		await commands.get("kaijuNC.quickToggle.orphanAlertsOff")();
		assert.equal(diagnostics.get("second.nc").length, 1, "Explicit file override takes precedence over default");
		assert.equal(getOrphanAlertsEnabled(first), false);
		await setOrphanAlertOverride(second, undefined);
		assert.equal(getOrphanAlertsEnabled(second), false, "Removing override restores Settings inheritance");
		const manifest = require("../package.json");
		for (const suffix of ["On", "Off"]) {
			const command = `kaijuNC.quickToggle.orphanAlerts${suffix}`;
			assert.ok(manifest.contributes.commands.some(item => item.command === command));
			assert.ok(manifest.contributes.menus["kaijuNC.quickTogglesMenu"].some(item => item.command === command));
		}
	} finally {
		configurationValues.delete(key);
		for (const subscription of context.subscriptions) subscription.dispose();
		initializeAlertState(undefined);
	}
});

test("a macro in a skip move's touch value counts as used", () => {
	const { getTouchRange } = require("../src/MetaMotionEngine");
	const options = { machineMode: "mill", gCodeDialectId: "fanucIso" };
	const inspect = source => {
		const result = inspectOrphanMacros(makeDocument(source), { ignoredMacros: "", getTouchRange: line => getTouchRange(line, options) });
		return [result.unusedDefinitions, result.undefinedUses].map(items => items.map(item => `${item.macro}:${item.occurrences.map(at => `${at.line},${at.start}-${at.end}`)}`));
	};
	assert.deepEqual(inspect("#101=-3.\nG31 Z-10. F100. (TOUCH [@#101])\nM30"), [[], []]);
	assert.deepEqual(inspect("#101=-3.\nG31 Z-10. F100. (TOUCH Z {#101})\nM30")[0].length, 0);
	assert.deepEqual(inspect("#101=-3.\nG1 Z-10. F100. (TOUCH [@#101])\nM30"), [["#101:0,0-4"], []], "not a skip move");
	assert.deepEqual(inspect("G31 Z-10. F100. (TOUCH [@#102])\nM30"), [[], ["#102:0,25-29"]]);
});
