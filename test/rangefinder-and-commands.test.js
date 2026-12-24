// Behavioral tests for KAIJU Rangefinder, Sense GOTO-fork resolution alerts,
// and Reconstructor's interactive command-palette options flow.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const {
	registerKaijuRangefinder,
	findCurrentToolRange,
	findCurrentNBlock,
	makeSelectionRange
} = require("../src/kaijuRangefinder");
const { registerKaijuSenseFork, getGotoForkSnapshot } = require("../src/kaijuSense/fork");
const { registerFormatCommand } = require("../src/kaijuReconstructor/command");

test("Rangefinder selects tool ranges, N blocks and between-label spans cleanly", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	registerKaijuRangefinder({ subscriptions });

	const program = [
		"O1000",
		"N10 (Setup)",
		"T01 M06 (" + "A".repeat(130) + ")",
		"G00 X0. Y0. Z10.",
		"N20 (Second tool)",
		"T02 M06",
		"(N999 inside comment must be ignored)",
		"G01 X20. F100.",
		"N30 (Finish)",
		"M30"
	].join("\n");

	// Non-G-code editor warns and stops.
	const plain = host.makeTextDocument("hello", "notes.txt");
	plain.languageId = "plaintext";
	await host.showEditor(plain, 0);
	host.messages.length = 0;
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.match(host.messages.at(-1).message, /Open a G-code document/);

	const doc = host.makeTextDocument(program, "rangefinder.nc");
	let editor = await host.showEditor(doc, 3);

	// Cancelling the top-level menu leaves selection alone.
	host.ui.quickPick = () => undefined;
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.equal(editor.selection.start.line, 3);

	// Current Tool Range selects T01 (lines 2..4, 0-based).
	host.ui.quickPick = items => items.find(item => item.rangefinderAction === "currentTool");
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.equal(editor.selection.start.line, 2);
	assert.equal(editor.selection.end.line, 4);
	assert.match(host.messages.at(-1).message, /T01: L3-L5/);

	// Current Tool Range outside any tool range warns.
	editor.selection = new host.Selection(0, 0);
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.match(host.messages.at(-1).message, /could not find a tool range at the cursor/);

	// Tool Range picker selects T02 and truncates long preview lines.
	let pickedItems;
	let step = 0;
	host.ui.quickPick = items => {
		if (step++ === 0) return items.find(item => item.rangefinderAction === "tool");
		pickedItems = items;
		return items.find(item => item.label === "T02");
	};
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.ok(pickedItems[0].detail.endsWith("..."), "long tool line preview is truncated");
	assert.equal(editor.selection.start.line, 5);
	assert.equal(editor.selection.end.line, 9);

	// Tool Range on a file with no tools warns.
	const noTools = host.makeTextDocument("G00 X0.\nM30", "notools.nc");
	await host.showEditor(noTools, 0);
	host.ui.quickPick = items => items.find(item => item.rangefinderAction === "tool");
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.match(host.messages.at(-1).message, /could not find any tool ranges/);

	// Between N Labels selects inclusive range even when picked in reverse order,
	// and ignores N999 inside a comment.
	editor = await host.showEditor(doc, 0);
	let labelChoices;
	step = 0;
	host.ui.quickPick = items => {
		if (step === 0) { step++; return items.find(item => item.rangefinderAction === "labels"); }
		if (step === 1) { step++; labelChoices = items; return items.find(item => item.label === "N30"); }
		return items.find(item => item.label === "N10");
	};
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.deepEqual(labelChoices.map(item => item.label), ["N10", "N20", "N30"]);
	assert.equal(editor.selection.start.line, 1);
	assert.equal(editor.selection.end.line, 8);

	// Between N Labels warns with fewer than 2 labels.
	const oneLabel = host.makeTextDocument("N10 G0 X0.\nM30", "onelabel.nc");
	await host.showEditor(oneLabel, 0);
	host.ui.quickPick = items => items.find(item => item.rangefinderAction === "labels");
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.match(host.messages.at(-1).message, /at least two N labels/);

	// Current N Block selects from N20 to the line before N30, and N30 to EOF.
	editor = await host.showEditor(doc, 6);
	host.ui.quickPick = items => items.find(item => item.rangefinderAction === "currentNBlock");
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.equal(editor.selection.start.line, 4);
	assert.equal(editor.selection.end.line, 7);

	editor.selection = new host.Selection(9, 0);
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.equal(editor.selection.start.line, 8);
	assert.equal(editor.selection.end.line, 9);

	editor.selection = new host.Selection(0, 0);
	await vscode.commands.executeCommand("kaijuNC.rangefinder");
	assert.match(host.messages.at(-1).message, /could not find an N block at the cursor/);

	// Exported helpers clamp and order boundaries.
	assert.equal(findCurrentToolRange([{ tool: "T1", startLine: 2, endLine: 5 }], 4).tool, "T1");
	assert.equal(findCurrentNBlock(doc, 0), undefined);
	const clamped = makeSelectionRange(doc, 99, -5);
	assert.equal(clamped.start.line, 0);
	assert.equal(clamped.end.line, doc.lineCount - 1);

	for (const item of subscriptions) item.dispose();
});

test("Sense fork watcher follows labels by program, wherever they are, once typing pauses", async () => {
	const host = installFakeHost();
	const details = [];
	vscode.window.createOutputChannel = () => ({ appendLine: line => details.push(line), show() {}, dispose() {} });
	const subscriptions = [];
	registerKaijuSenseFork({ subscriptions });
	const cases = [
		["above its GOTO", ["N10 G0 X1. (first)\nN10 G0 X2. (second)\nGOTO 10", "N10 G0 X2. (second)\nGOTO 10"]],
		["in another program", ["O1\nGOTO 10\nN10 M30\nO2\nN10 M99", "O1\nGOTO 10\nN10 M30\nO2\nM99"]],
		["typing N100", ["GOTO 10\nN10 M0\nN1\nM30", "GOTO 10\nN10 M0\nN10\nM30", "GOTO 10\nN10 M0\nN100\nM30"]]
	];
	for (const [name, [before, ...edits]] of cases) {
		await host.fire("openDocument", host.makeTextDocument(before, `${name}.nc`));
		for (const text of edits) await host.fire("changeDocument", { document: host.makeTextDocument(text, `${name}.nc`), contentChanges: [] });
	}
	await new Promise(resolve => setTimeout(resolve, 1300));
	assert.equal(host.messages.length, 1);
	assert.match(details.join("\n"), /Origin:\nLine 2 GOTO 10\nDeleted Target:\nLine 1 \(first\)\nTarget:\nLine 1 \(second\)/);
	for (const item of subscriptions) item.dispose();
});

test("Sense fork watcher alerts when a duplicate GOTO target resolves to one label", async () => {
	const host = installFakeHost();
	const outputLines = [];
	let shown = false;
	vscode.window.createOutputChannel = () => ({
		appendLine: line => outputLines.push(line),
		show: () => { shown = true; },
		dispose() {}
	});

	const subscriptions = [];
	const forkedText = [
		"N05 IF [#100 EQ 1] GOTO10 (branch)",
		"GOTO 20",
		"N10 G01 X10. (first)",
		"N10 G01 X20. (second)",
		"N20 M30"
	].join("\n");
	const doc = host.makeTextDocument(forkedText, "fork.nc");
	await host.showEditor(doc, 0);
	registerKaijuSenseFork({ subscriptions });

	const before = getGotoForkSnapshot(doc);
	assert.equal([...before.references.values()].find(ref => ref.label === "10").targetCount, 2);

	// Remove the duplicate N10 so GOTO10 now resolves unambiguously to one target.
	const resolvedText = forkedText.replace("N10 G01 X20. (second)", "G01 X20. (second)");
	const updated = host.makeTextDocument(resolvedText, "fork.nc");
	host.ui.message = () => "Show Details";
	host.messages.length = 0;
	await host.fire("changeDocument", { document: updated, contentChanges: [] });
	await host.waitFor(() => host.messages.some(item => item.message === "Kaiju Alert: Fork eliminated"), "the alert after a pause");
	await new Promise(resolve => setImmediate(resolve));

	assert.ok(shown, "choosing Show Details opens the output channel");
	assert.match(outputLines.join("\n"), /Line 1 label N05 IF GOTO 10 \(branch\)/);
	assert.match(outputLines.join("\n"), /Deleted Target:\nLine 4 \(second\)/);
	assert.match(outputLines.join("\n"), /Target:\nLine 3 \(first\)/);

	// Non-gcode documents and closed documents are handled cleanly.
	const txt = host.makeTextDocument("GOTO 10\nN10\nN10", "plain.txt");
	txt.languageId = "plaintext";
	await host.fire("openDocument", txt);
	await host.fire("changeDocument", { document: txt, contentChanges: [] });
	await host.fire("closeDocument", updated);

	for (const item of subscriptions) item.dispose();
});

test("Reconstructor command enforces single decimal selection, applies edits, and reports no-ops", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	registerFormatCommand({ subscriptions });

	// Non-G-code editor warns.
	const plain = host.makeTextDocument("text", "readme.txt");
	plain.languageId = "plaintext";
	await host.showEditor(plain, 0);
	host.messages.length = 0;
	await vscode.commands.executeCommand("kaijuNC.formatDocument");
	assert.match(host.messages.at(-1).message, /Open a G-code document/);

	// Drive the QuickPick selection handler: empty decimal selection restores the active one,
	// selecting a new decimal replaces the old one, and auto-semicolon toggles alongside it.
	let quickPickBehavior = "select2WithSemi";
	vscode.window.createQuickPick = () => {
		let onChange, onAccept, onHide;
		const qp = {
			items: [],
			selectedItems: [],
			onDidChangeSelection: fn => { onChange = fn; },
			onDidAccept: fn => { onAccept = fn; },
			onDidHide: fn => { onHide = fn; },
			hide() { onHide && onHide(); },
			dispose() {},
			show() {
				if (quickPickBehavior === "cancel") {
					onHide && onHide();
					return;
				}
				if (quickPickBehavior === "select2WithSemi") {
					// Clearing decimals must keep the prior decimal item selected.
					onChange([]);
					assert.equal(qp.selectedItems.filter(item => typeof item.decimalPlaces === "number").length, 1);
					// Adding decimal 2 + autoSemicolon replaces decimal 3 with decimal 2.
					const dec2 = qp.items.find(item => item.decimalPlaces === 2);
					const semi = qp.items.find(item => item.autoSemicolon);
					onChange([...qp.selectedItems, dec2, semi]);
					assert.deepEqual(
						qp.selectedItems.filter(item => typeof item.decimalPlaces === "number").map(item => item.decimalPlaces),
						[2]
					);
				}
				onAccept && onAccept();
			}
		};
		return qp;
	};

	const doc = host.makeTextDocument("g1 x10 f100\nm30", "fmt-cmd.nc");
	const editor = await host.showEditor(doc, 0);

	// Cancel does nothing.
	quickPickBehavior = "cancel";
	await vscode.commands.executeCommand("kaijuNC.formatDocument");
	assert.equal(editor.edits.length, 0);

	// Accept 2 decimals + autoSemicolon edits the document.
	quickPickBehavior = "select2WithSemi";
	await vscode.commands.executeCommand("kaijuNC.formatDocument");
	assert.equal(editor.edits.length, 1);
	assert.equal(editor.edits[0].newText, "G01 X10.00 F100.00;\nM30;");

	// Already-formatted document reports no changes needed.
	const already = host.makeTextDocument("G01 X10.000 F100.000\nM30", "fmt-noop.nc");
	const noopEditor = await host.showEditor(already, 0);
	quickPickBehavior = "default";
	host.messages.length = 0;
	await vscode.commands.executeCommand("kaijuNC.formatDocument");
	assert.equal(noopEditor.edits.length, 0);
	assert.match(host.messages.at(-1).message, /No formatting changes needed/);

	for (const item of subscriptions) item.dispose();
});
