const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, vscode } = require("./helpers");

// Registers Alert against a minimal event surface and counts analyses.
function registerWithFakeEditor() {
	const handlers = {};
	const sets = [];
	const listen = name => listener => { handlers[name] = listener; return { dispose() {} }; };
	const saved = {
		languages: vscode.languages,
		window: { ...vscode.window },
		workspace: { ...vscode.workspace }
	};
	vscode.languages = {
		createDiagnosticCollection: () => ({ set(uri, value) { sets.push(value); }, delete() {}, dispose() {} })
	};
	Object.assign(vscode.window, {
		activeTextEditor: undefined,
		visibleTextEditors: [],
		onDidChangeActiveTextEditor: listen("activeEditor")
	});
	Object.assign(vscode.workspace, {
		onDidOpenTextDocument: listen("open"),
		onDidChangeTextDocument: listen("change"),
		onDidChangeConfiguration: listen("configuration"),
		onDidCloseTextDocument: listen("close")
	});
	const context = { subscriptions: [], workspaceState: { get: (key, fallback) => fallback, update: async () => {} } };
	delete require.cache[require.resolve("../src/kaijuAlert/diagnostics")];
	require("../src/kaijuAlert/diagnostics").registerDiagnostics(context);
	const restore = () => {
		for (const disposable of context.subscriptions) disposable.dispose?.();
		vscode.languages = saved.languages;
		Object.assign(vscode.window, saved.window);
		Object.assign(vscode.workspace, saved.workspace);
	};
	return { handlers, sets, restore };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test("typing doesn't run Alert on every keystroke", async () => {
	const { handlers, sets, restore } = registerWithFakeEditor();
	try {
		const document = makeDocument("G0 X10\nG1 X20 F100", { uri: "typing.nc" });
		for (let key = 0; key < 20; key++) handlers.change({ document, contentChanges: [{ text: "1" }] });
		assert.equal(sets.length, 0, "no analysis while typing");
		await wait(400);
		assert.equal(sets.length, 1, "one quick pass after typing pauses");
		await wait(800);
		assert.equal(sets.length, 2, "then one full pass");
		handlers.change({ document, contentChanges: [] });
		await wait(1000);
		assert.equal(sets.length, 2, "a change with no text edit (such as saving) doesn't re-run");
	} finally {
		restore();
	}
});

test("very large programs skip the quick pass and get only the full pass", async () => {
	const { handlers, sets, restore } = registerWithFakeEditor();
	try {
		const lines = Array.from({ length: 20001 }, (_, index) => `G1 X${index}.`);
		const document = makeDocument(lines.join("\n"), { uri: "large.nc" });
		handlers.change({ document, contentChanges: [{ text: "1" }] });
		await wait(400);
		assert.equal(sets.length, 0);
		await wait(800);
		assert.equal(sets.length, 1);
	} finally {
		restore();
	}
});
