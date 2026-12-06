const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument, configurationValues, localizedManifest } = require("./helpers");
const { registerKaijuQuickToggles } = require("../src/kaijuQuickToggles");
const manifest = localizedManifest();

test("unbound G-code quick toggle updates setting, context and reacts to configuration changes", async () => {
	const commands = new Map();
	const contexts = new Map();
	let configurationChanged;
	vscode.commands = {
		registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; },
		async executeCommand(command, name, value) { if (command === "setContext") contexts.set(name, value); }
	};
	vscode.window.activeTextEditor = { document: makeDocument("G123") };
	vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() {} });
	vscode.window.showInformationMessage = () => {};
	vscode.workspace.onDidChangeConfiguration = handler => { configurationChanged = handler; return { dispose() {} }; };
	registerKaijuQuickToggles({ subscriptions: [] });
	const key = "kaijuNC.alerts.unboundGCodes.enabled";
	const context = "kaijuNC.quickToggle.unboundGCodesEnabled";
	try {
		assert.equal(contexts.get(context), false);
		await commands.get("kaijuNC.quickToggle.unboundGCodesOff")();
		assert.equal(configurationValues.get(key), true);
		assert.equal(contexts.get(context), true);
		await commands.get("kaijuNC.quickToggle.unboundGCodesOn")();
		assert.equal(configurationValues.get(key), false);
		configurationValues.set(key, false);
		configurationChanged({ affectsConfiguration: name => name === key });
		assert.equal(contexts.get(context), false);
		for (const suffix of ["On", "Off"]) {
			const command = `kaijuNC.quickToggle.unboundGCodes${suffix}`;
			assert.ok(manifest.contributes.commands.some(entry => entry.command === command));
			assert.ok(manifest.contributes.menus["kaijuNC.quickTogglesMenu"].some(entry => entry.command === command));
		}
	} finally { configurationValues.delete(key); }
});

test("the Codex page lists every toggle in the menu, and its setting", () => {
	const page = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "codex", "quick-toggles.md"), "utf8");
	const titles = manifest.contributes.menus["kaijuNC.quickTogglesMenu"]
		.map(item => manifest.contributes.commands.find(entry => entry.command === item.command).title.replace(/: O(?:n|ff)$/, ""));
	const settings = manifest.contributes.configuration.flatMap(section => Object.keys(section.properties));
	for (const title of new Set(titles)) {
		const row = page.match(new RegExp(`\\| \\*\\*${title}\\*\\* \\| \`(.+?)\``));
		assert.ok(row, title);
		assert.ok(settings.includes(row[1]), row[1]);
	}
	assert.equal(page.match(/^\| \*\*/gm).length, new Set(titles).size * 2, "and nothing else");
});

test("Block Delete skips the blocks the Codex page says it does", () => {
	const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
	const key = "kaijuNC.machineProfiles.blockDelete";
	const page = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "codex", "quick-toggles.md"), "utf8").replace(/\r/g, "");
	const document = makeDocument(page.match(/```gcode\n([^]*?)\n```/)[1]);
	const run = () => buildExecutionTrace(document, { includeExecutionEntries: true }).executionEntries.filter(entry => /[GM]\d/.test(entry.effectiveCodeLine)).map(entry => entry.lineNumber + 1);
	try {
		assert.deepEqual(run(), [1, 2, 3, 4, 5]);
		configurationValues.set(key, true);
		assert.deepEqual(run(), [1, 5]);
	} finally { configurationValues.delete(key); }
});
