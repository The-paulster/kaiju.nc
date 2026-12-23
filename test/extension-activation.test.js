// Activates the real extension against a recording fake of the VS Code API,
// then drives the features no other unit test loads: Sense (hover, status bar,
// macro hover, N-label navigation), the Trace status bar and the
// Format command. The real-host integration suite covers the same paths in VS
// Code itself; this keeps them in the fast suite and in coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { configurationValues, vscode } = require("./helpers");
const packageJson = require("../package.json");

const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const { registered, statusBarItems, Position, Selection } = host;
const machine = require("../src/MetaMachineMode");
const makeTextDocument = (source, name) => host.makeTextDocument(source, name);
const showEditor = (document, line, character) => host.showEditor(document, line, character);
const waitFor = (condition, description) => host.waitFor(condition, description);

const hoverText = hover => hover ? hover.contents.map(content => typeof content === "string" ? content : content.value).join("\n") : "";
const readableText = html => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const allHoverText = (document, position) => registered.hoverProviders.map(provider => hoverText(provider.provideHover(document, position))).filter(Boolean).join("\n");

const collections = [];
const { createDiagnosticCollection } = vscode.languages;
vscode.languages.createDiagnosticCollection = name => {
	collections.push(createDiagnosticCollection(name));
	return collections.at(-1);
};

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

test("changing a file's language starts or clears its alerts, stripes and trace", async () => {
	const findings = document => collections.flatMap(collection => collection.get(document.uri) || []).length;
	const stripes = () => [...host.decorations.values()].filter(entry => entry.type.options.gutterIconPath).flatMap(entry => entry.ranges).length;
	// VS Code's own order; the editor stays active throughout.
	const setLanguage = async (document, language) => {
		await host.fire("closeDocument", document);
		document.languageId = language;
		await host.fire("openDocument", document);
	};
	const document = makeTextDocument("G21 G90 G17\nT1 M6\nG0 X100 Y0. Z5.\nG2 X130. Y0. R5. F100.\nM30", "O1234");
	document.languageId = "plaintext";
	await machine.setMachineMode(document, "mill");
	await showEditor(document, 0);
	assert.equal(findings(document) + stripes(), 0);
	await setLanguage(document, "gcode");
	await waitFor(() => findings(document) === 2 && stripes() === 4, "the decimal, the arc and T1's stripe");
	await setLanguage(document, "plaintext");
	await new Promise(resolve => setTimeout(resolve, 1500));
	assert.equal(findings(document) + stripes(), 0);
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

test("a GOTO goes to the N block of its own program, also written straight after an N number", async () => {
	const { buildLabelReferenceDecorations } = require("../src/kaijuSense/nLabels");
	const document = makeTextDocument("O1\nIF [#1 EQ 1] GOTO 10\nN5GOTO20\nN10 G0 X1.\nN20 M30\nO2\nGOTO 10\nN10 G0 X2.\nGOTO 20\nM99", "programs.nc");
	await showEditor(document, 0);
	const targetOf = line => {
		const position = new Position(line, document.lineAt(line).text.indexOf("GOTO"));
		return registered.definitionProviders.map(provider => provider.provideDefinition(document, position)).flat().find(Boolean)?.range.start.line;
	};
	assert.deepEqual([1, 2, 6, 8].map(targetOf), [3, 4, 7, undefined]);
	assert.match(readableText(allHoverText(document, new Position(6, 1))), /Jumps to N10 L8/);
	assert.deepEqual(buildLabelReferenceDecorations(document).map(({ range, renderOptions }) => [range.start.line, renderOptions.after.contentText.slice(-5)]),
		[[3, "1 ref"], [4, "1 ref"], [7, "1 ref"]]);
});

// Editors that keep their own decorations: { editor, highlighted() }.
function makeEditors(documents) {
	return documents.map(document => {
		const editor = host.editorFor(document, 0);
		const shown = new Map();
		editor.setDecorations = (type, ranges) => shown.set(type.key, ranges);
		return Object.assign(editor, { decorated: () => [...shown.values()].flat().map(({ range }) => range.start.line) });
	});
}

test("hovering a GOTO highlights its label in every editor of that program only", async () => {
	const { vscode } = require("./helpers");
	const first = makeTextDocument("GOTO 10\nN10 M30", "first.nc");
	const second = makeTextDocument("G0 X1.\nGOTO 10\nN10 M30", "second.nc");
	const editors = makeEditors([first, first, second]);
	vscode.window.visibleTextEditors = editors;
	allHoverText(first, new Position(0, 1));
	assert.deepEqual(editors.map(editor => editor.decorated()), [[1], [1], []]);
	allHoverText(second, new Position(1, 1));
	assert.deepEqual(editors.map(editor => editor.decorated()), [[], [], [2]]);
});

test("a new language mode puts the label markers and the bar there, or takes them away", async () => {
	const { vscode } = require("./helpers");
	const document = makeTextDocument("G90 G0 X1.\nGOTO 10\nN10 M30", "language.nc");
	document.languageId = "plaintext";
	const [editor] = makeEditors([document]);
	vscode.window.visibleTextEditors = [editor];
	vscode.window.activeTextEditor = editor;
	const bar = () => statusBarItems.some(item => item.visible && /^G90/.test(item.text));
	const change = async languageId => {
		await host.fire("closeDocument", document);
		document.languageId = languageId;
		await host.fire("openDocument", document);
	};
	await change("gcode");
	await waitFor(() => editor.decorated().includes(2), "the marker");
	assert.ok(bar());
	await change("plaintext");
	await waitFor(() => !editor.decorated().length, "no marker");
	assert.ok(!bar());
});

test("behind a long loop the bar is empty until it is ready, not another program's", async () => {
	const { getExecutionTrace, scheduleExecutionTrace } = require("../src/MetaExecutionTrace");
	const looping = makeTextDocument("G91 G20 G1 X1. F10.\n#1=0\nWHILE [#1 LT 100000] DO1\n#1=#1+1\nEND1\nG0 X0.\nM30", "looping.nc");
	await machine.setMachineMode(looping, "mill");
	scheduleExecutionTrace(looping);
	await host.waitFor(() => getExecutionTrace(looping)?.status === "ready", "the loop's trace", 20000);
	const other = makeTextDocument("G90 G21 G0 X0.\nM30", "other.nc");
	await machine.setMachineMode(other, "mill");
	const shown = () => statusBarItems.filter(item => item.visible && item.alignment === 1).map(item => item.text).join(" ");
	await showEditor(other, 1);
	assert.match(shown(), /G90/);
	await showEditor(looping, 5);
	assert.doesNotMatch(shown(), /G90|G21/);
	await waitFor(() => /G91.*G20/.test(shown()), "the bar of the program shown");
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

test("Toggle Comment comments out each line on its own and restores only those", async () => {
	const toggle = async (lines, selection = new Selection(0, 0, lines.length - 1, 1)) => {
		const editor = await showEditor(makeTextDocument(lines.join("\n"), "comments.nc"), 0);
		editor.selections = [selection];
		await registered.commands.get("kaijuNC.toggleComment")();
		const result = [...lines];
		for (const { range, newText } of editor.edits) result[range.start.line] = newText;
		return { lines: result, selections: editor.selections };
	};
	const source = ["(ROUGH)", "  G1 Z-50. (DOWN) M8;", "(G1 Z-60.)", "(/ G1 Z-70.)", "", "%", "/2 M30"];
	const commented = ["(ROUGH)", "  (/ G1 Z-50. M8); (DOWN)", "(G1 Z-60.)", "(/ / G1 Z-70.)", "", "%", "(/ /2 M30)"];
	const restored = ["(ROUGH)", "  G1 Z-50. M8; (DOWN)", "(G1 Z-60.)", "(/ G1 Z-70.)", "", "%", "/2 M30"];
	assert.deepEqual((await toggle(source)).lines, commented);
	assert.deepEqual((await toggle(commented)).lines, restored);
	assert.deepEqual((await toggle(restored)).lines, commented);

	assert.deepEqual((await toggle(["(G1 X5. F#1)"])).lines, ["G1 X5. F#1"], "a move commented out by hand");
	assert.deepEqual((await toggle(["(OP10 X5.)", "(ROUGH)"])).lines, ["(OP10 X5.)", "(ROUGH)"], "notes never become code");
	assert.deepEqual((await toggle(["G1 X5.) Y6."])).lines, ["(/ G1 X5. Y6.)"]);

	const partial = await toggle(["G1 X5.", "G1 X6."], new Selection(0, 3, 1, 0));
	assert.deepEqual(partial.lines, ["(/ G1 X5.)", "G1 X6."], "a selection that ends at the start of a line leaves it out");
	assert.deepEqual([partial.selections[0].anchor, partial.selections[0].active].map(({ line, character }) => [line, character]), [[0, 6], [1, 0]]);

	const configuration = fs.readFileSync(path.join(__dirname, "..", "language-configuration.json"), "utf8");
	assert.doesNotMatch(configuration, /lineComment|blockComment/, "VS Code's own toggles would leave code live");
});
