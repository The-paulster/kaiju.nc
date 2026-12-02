const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument, configurationValues } = require("./helpers");
const { maskDeletedBlock } = require("../src/MetaTextRanges");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { registerKaijuQuickToggles } = require("../src/kaijuQuickToggles");
const manifest = require("../package.json");

const KEY = "kaijuNC.machineProfiles.blockDelete";
test.afterEach(() => configurationValues.delete(KEY));

test("only a leading slash deletes a block; offsets and the N label stay", () => {
	for (const line of ["/G1 X1.", "/1 G1 X1.", "  /9G1 X1."]) {
		assert.equal(maskDeletedBlock(line), " ".repeat(line.length));
	}
	assert.equal(maskDeletedBlock("N10 /2 G1"), "N10      ");
	assert.equal(maskDeletedBlock("/G1 X1.; G1 X2."), "       ; G1 X2.");
	for (const line of ["G1 X[#1/2]", "#1=4/2", "G1 X1."]) assert.equal(maskDeletedBlock(line), line);
});

test("the switch decides whether / blocks run in the trace and Decomposition", async () => {
	const document = makeDocument("#100=1.\n/#100=2.\nN10 /3 #100=3.\nG1 X#100 F100.\nM30");
	const finalX = () => buildExecutionTrace(document, { includeExecutionEntries: true })
		.executionEntries.find(entry => entry.lineNumber === 3).macroValues["#100"];
	assert.equal(finalX(), 3);
	configurationValues.set(KEY, true);
	assert.equal(finalX(), 1);
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true });
	assert.equal(trace.blockDelete, true);
	assert.equal(trace.executionEntries.some(entry => entry.lineNumber === 1), false);
	assert.match((await decomposeDocument(document, { promptForUnknownMacros: false })).text, /X1/);
});

test("deleted control flow is not followed, and a label before the slash is still a target", () => {
	const document = makeDocument("GOTO 10\nM30\nN10 /GOTO 99\n/WHILE [1 EQ 1] DO1\n/END1\nM30");
	assert.notEqual(buildExecutionTrace(document).status, "ready");
	configurationValues.set(KEY, true);
	const trace = buildExecutionTrace(document);
	assert.deepEqual(trace.problems, []);
	assert.equal(trace.status, "ready");
});

test("as-written motion skips deleted blocks too", () => {
	const document = makeDocument("G1 X10. F100.\n/G1 X20.\nG1 X30.\nM30");
	const lines = () => analyzeVisionRange(document, undefined, getVisionOptions(document)).rows
		.filter(row => row.path || row.pathPoints || /G/.test(row.instruction || "")).length;
	const off = lines();
	configurationValues.set(KEY, true);
	assert.equal(lines(), off - 1);
});

test("the quick toggle flips the switch and its menu state", async () => {
	const commands = new Map();
	const contexts = new Map();
	vscode.commands = {
		registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; },
		async executeCommand(command, name, value) { if (command === "setContext") contexts.set(name, value); }
	};
	vscode.window.activeTextEditor = { document: makeDocument("/G1") };
	vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() {} });
	vscode.window.showInformationMessage = () => {};
	vscode.workspace.onDidChangeConfiguration = () => ({ dispose() {} });
	registerKaijuQuickToggles({ subscriptions: [] });
	assert.equal(contexts.get("kaijuNC.quickToggle.blockDeleteEnabled"), false);
	await commands.get("kaijuNC.quickToggle.blockDeleteOff")();
	assert.equal(configurationValues.get(KEY), true);
	assert.equal(contexts.get("kaijuNC.quickToggle.blockDeleteEnabled"), true);
	await commands.get("kaijuNC.quickToggle.blockDeleteOn")();
	assert.equal(configurationValues.get(KEY), false);
	for (const suffix of ["On", "Off"]) {
		const command = `kaijuNC.quickToggle.blockDelete${suffix}`;
		assert.ok(manifest.contributes.commands.some(entry => entry.command === command));
		assert.ok(manifest.contributes.menus["kaijuNC.quickTogglesMenu"].some(entry => entry.command === command));
	}
});
