// Activates the real extension against a recording fake of the VS Code API,
// then drives the features no other unit test loads: Sense (hover, status bar,
// macro hover, N-label navigation, tool marks), the Trace status bar and the
// Format command. The real-host integration suite covers the same paths in VS
// Code itself; this keeps them in the fast suite and in coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues } = require("./helpers");
const packageJson = require("../package.json");

const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const { registered, statusBarItems, decorations, Position } = host;
const machine = require("../src/MetaMachineMode");
const makeTextDocument = (source, name) => host.makeTextDocument(source, name);
const showEditor = (document, line, character) => host.showEditor(document, line, character);
const waitFor = (condition, description) => host.waitFor(condition, description);

const hoverText = hover => hover ? hover.contents.map(content => typeof content === "string" ? content : content.value).join("\n") : "";
const readableText = html => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const allHoverText = (document, position) => registered.hoverProviders.map(provider => hoverText(provider.provideHover(document, position))).filter(Boolean).join("\n");

test.before(() => {
	configurationValues.clear();
	host.activate();
});

test("activation registers every contributed command, once", () => {
	const contributed = packageJson.contributes.commands.map(command => command.command);
	assert.deepEqual(contributed.filter(id => !registered.commands.has(id)), [], "every command in package.json has a handler");
	for (const menu of Object.values(packageJson.contributes.menus || {})) {
		for (const item of menu) if (item.command) assert.ok(registered.commands.has(item.command), `menu command ${item.command} is registered`);
	}
	assert.ok(registered.hoverProviders.length >= 2, "Sense motion and macro hovers");
	assert.equal(registered.formattingProviders.length, 1, "one Format Document provider");
	assert.ok(host.context.subscriptions.length > 20);
});

test("the right-click menu stays short, and every submenu it opens has items", () => {
	const { menus, submenus } = packageJson.contributes;
	const top = menus["editor/context"];
	assert.ok(top.length <= 7, `${top.length} items`);
	assert.deepEqual(submenus.map(entry => entry.id).filter(id => !menus[id]?.length || !top.some(item => item.submenu === id)), []);
	assert.ok(top.every(item => !item.submenu || submenus.some(entry => entry.id === item.submenu)));
	assert.equal(top.at(-1).submenu, "kaijuNC.quickTogglesMenu");
	const reachable = new Set([...top, ...submenus.flatMap(entry => menus[entry.id])].map(item => item.command));
	for (const command of ["formatDocument", "aliasMacros", "rangefinder", "macroHistory", "decompose", "orphanKiller", "nMap", "vision", "chronoblade", "codex", "settings", "machineProfiles.manage"]) {
		assert.ok(reachable.has(`kaijuNC.${command}`), command);
	}
});

test("Sense hovers a move with its distance and time, and a macro with its value", async () => {
	const document = makeTextDocument("G90 G17 G94\nG0 X0 Y0 Z0\nG1 X10. F100.\n#100=2.5 (DEPTH)\nG1 Z-#100", "hover.nc");
	await machine.setMachineMode(document, "mill");
	await showEditor(document, 2);
	const move = allHoverText(document, new Position(2, 1));
	const moveText = readableText(move);
	assert.match(moveText, /^G1 Linear feed .*KAIJU Sense/);
	assert.match(moveText, /Path length 10\.000/);
	assert.match(moveText, /Time 6\.00 s/, "100 mm/min over 10 mm is 6 seconds");
	assert.match(moveText, /Feed F100\.000 per min/);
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
	host.ui.formatOptions = "cancel";
	await registered.commands.get("kaijuNC.formatDocument")();
	assert.equal(editor.edits.length, 1, "cancelling the options changes nothing");
	host.ui.formatOptions = "accept";
});
