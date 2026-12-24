// Regression tests for the 0.7.1 fixes.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const { buildAliasEntries, buildMacroAliasMap } = require("../src/MetaMacroEngine");
const { describeAliasConflicts, getAliasModeState, toggleAliases } = require("../src/kaijuAlias");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
const { createReportSource } = require("../src/MetaReportSource");
const nLabels = require("../src/kaijuSense/nLabels");
const { registerKaijuSenseFork } = require("../src/kaijuSense/fork");

async function toggle(text) {
	const document = host.makeTextDocument(text, "alias.nc");
	const editor = host.editorFor(document, 0);
	await toggleAliases(editor, buildAliasEntries(document).filter(entry => entry.alias));
	return editor.edits.length ? editor.edits[0].newText : text;
}

test("variables whose comments make the same alias keep their numbers", async () => {
	const text = "#100=1. (Stock diameter)\n#101=2. (Stock-diameter)\n#102=3. (Depth)\nG01 X#100 Y#101 Z#102";
	const aliased = await toggle(text);
	assert.match(aliased, /G01 X#100 Y#101 Z#depth/);
	assert.equal(await toggle(aliased), text);
	const entries = buildAliasEntries(makeDocument(text));
	assert.match(describeAliasConflicts(entries), /#100 \(Stock diameter, line 1\) and #101 \(Stock-diameter, line 2\) share #stock_diameter/);
	assert.equal(buildMacroAliasMap(makeDocument(text)).has("#STOCK_DIAMETER"), false);
	assert.equal(describeAliasConflicts(buildAliasEntries(makeDocument("#1=1. (A)\n#2=1. (B)"))), "");
});

test("a naming line keeps its own macro wherever it stands", async () => {
	for (const [text, aliased] of [
		["#100=12.7 (#100 TOOL DIA)\nG0 X#100\nM30", "#100=12.7 (#100 TOOL DIA)\nG0 X#tool_dia\nM30"],
		["#100=#100+1. (PASS COUNT)\nG0 X#100", "#100=#100+1. (PASS COUNT)\nG0 X#pass_count"],
		["#100=5. (#100 = OD) #101=#100+#101 (#101 = ID)\nG0 X#100 Y#101", "#100=5. (#100 = OD) #101=#100+#101 (#101 = ID)\nG0 X#od Y#id"]
	]) {
		assert.equal(await toggle(text), aliased);
		assert.equal(await toggle(aliased), text);
	}
});

test("naming comments keep the numbers of other macros", async () => {
	for (const [text, aliased] of [
		["(#100 = DIAMETER [@20.])\n(#101 = HALF OF #100 [@10.])\n(#160 [@#100])\n(SEE #100)\nG0 X#101 Y#100 (#100)",
			"(#100 = DIAMETER [@20.])\n(#101 = HALF OF #100 [@10.])\n(#160 [@#100])\n(SEE #diameter)\nG0 X#half_of_100 Y#diameter (#diameter)"],
		["#100=20. (DIAMETER)\n#101=#100/2 (RADIUS, #100/2)\nG0 X#101", "#100=20. (DIAMETER)\n#101=#diameter/2 (RADIUS, #100/2)\nG0 X#radius_100_2"]
	]) {
		assert.equal(await toggle(text), aliased);
		assert.equal(await toggle(aliased), text);
	}
	assert.equal(await toggle("(#100 = SIZE [@2.])\n(#101 = COPY [@#size])\nG0 X#copy"), "(#100 = SIZE [@2.])\n(#101 = COPY [@#100])\nG0 X#101");
});

test("the alias state finds every use and reads each line once, however many names there are", () => {
	const header = Array.from({ length: 20 }, (_, index) => `#${100 + index}=1. (NAME ${index})`);
	const document = makeDocument([...header, "#101=#100+#name_1 (#100)", "G0 X#Name_2 Y#1000 Z#102", ...Array(500).fill("G1 X1.")].join("\n"));
	let reads = 0;
	const counted = { ...document, lineAt: line => { reads++; return document.lineAt(line); } };
	const find = options => {
		const { mode, aliasOccurrences, numericOccurrences } = getAliasModeState(counted, options);
		return [mode, ...[aliasOccurrences, numericOccurrences].map(list => list.map(use => `${use.lineNumber}:${use.start}-${use.end} ${use.macro} ${use.text}`))];
	};
	assert.deepEqual(find({}), ["mixed", ["20:10-17 #101 #name_1", "21:4-11 #102 #Name_2"], ["20:0-4 #101 #101", "20:5-9 #100 #100", "21:20-24 #102 #102"]]);
	assert.ok(reads < document.lineCount * 4, `${reads} reads of ${document.lineCount} lines`);
	assert.deepEqual(find({ caseSensitive: true })[1], ["20:10-17 #101 #name_1"]);
});

test("auto semicolons never split a block at a comment", () => {
	const options = { ...getFormattingOptions(makeDocument(""), {}), autoSemicolon: true };
	const format = text => formatDocumentText(text, options);
	for (const [text, pattern] of [
		["G1 X10. (rough pass) Y20. F100.", /^G01 X10\.000 ?\(rough pass\) ?Y20\.000 F100\.000;$/],
		["(OP1) G0 X1.", /^\(OP1\) ?G00 X1\.000;$/],
		["G1 X1. (a)", /^G01 X1\.000; \(a\)$/],
		["G1 X1. (a) Y2. (b)", /^G01 X1\.000 ?\(a\) ?Y2\.000; ?\(b\)$/],
		["(ONLY)", /^;\(ONLY\)$/],
		["G1 X1. (unclosed", /^G01 X1\.000; \(unclosed$/i]
	]) {
		const once = format(text);
		assert.match(once, pattern);
		assert.equal(format(once), once, "formatting twice changes nothing");
	}
});

test("a report keeps its program and selected lines", () => {
	const a = host.makeTextDocument("G0\nG1\nG2\nG3\nG4", "a.nc"), b = host.makeTextDocument("G0", "b.nc");
	const source = createReportSource();
	const editor = host.editorFor(a, 0);
	editor.selection = new host.Selection(1, 0, 3, 0);
	source.capture(editor);
	vscode.window.visibleTextEditors = [vscode.window.activeTextEditor = host.editorFor(b, 0)];
	vscode.workspace.textDocuments = [a, b];
	assert.equal(source.get().document, a, "background tab");
	const lines = () => { const range = source.getSelectedRange({ lineCount: 99 }); return [range.start.line, range.end.line]; };
	editor.selection = new host.Selection(4, 0);
	assert.deepEqual(lines(), [1, 2]);
	const edit = (document, from, to, text) => source.noteEdit({ document, contentChanges: [{ range: new vscode.Range(from, 0, to, 0), text }] });
	edit(a, 0, 0, "X\n");
	assert.deepEqual(lines(), [2, 3], "line added above");
	edit(a, 3, 3, "X\n");
	assert.deepEqual(lines(), [2, 4], "line added inside");
	edit(b, 0, 0, "X\n");
	edit(a, 0, 6, "1\n2\n3\n4\n5\n6\n");
	assert.deepEqual(lines(), [2, 4], "other file, and lines rewritten in place");
	vscode.workspace.textDocuments = [b];
	assert.equal(source.get(), undefined, "closed program is never replaced by the active one");
});

test("Vision saves offsets to the program it shows, not the active editor", async () => {
	let receive, html = "";
	vscode.window.createWebviewPanel = () => ({ webview: { get html() { return html; }, set html(value) { html = value; }, onDidReceiveMessage: handler => { receive = handler; }, postMessage: async () => true }, onDidDispose() {}, reveal() {} });
	await host.activate();
	const a = host.makeTextDocument("G0 X0\nG1 X10. F100.\nM30", "vision-a.nc"), b = host.makeTextDocument("G0 X1\nM30", "vision-b.nc");
	const { getDocumentWorkOffsets } = require("../src/MetaMachineMode");
	const before = JSON.stringify(getDocumentWorkOffsets(b));
	await host.showEditor(a);
	await vscode.commands.executeCommand("kaijuNC.vision");
	await host.showEditor(b);
	const message = { type: "saveOffsets", offsets: { G54: { x: 123 } }, referenceFrame: "G54", options: {} };
	await receive(message);
	assert.match(JSON.stringify(getDocumentWorkOffsets(a)), /123/);
	assert.equal(JSON.stringify(getDocumentWorkOffsets(b)), before);
	vscode.workspace.textDocuments = [b];
	host.messages.length = 0;
	await receive(message);
	assert.equal(JSON.stringify(getDocumentWorkOffsets(b)), before);
	assert.ok(host.messages.some(item => /closed/.test(item.message)));
	for (const item of host.context.subscriptions) item?.dispose?.();
});

test("moving the caret does not re-read the program's N labels", () => {
	const document = makeDocument(Array.from({ length: 5000 }, (_, index) => `N${index} G1 X1.`).join("\n") + "\nGOTO 7");
	let reads = 0;
	const lineAt = document.lineAt;
	document.lineAt = line => { reads++; return lineAt.call(document, line); };
	const at = line => nLabels.buildSelectionHighlightDecorations(document, [{ start: { line }, end: { line } }]);
	assert.equal(at(7).incomingReferences.length, 1);
	reads = 0;
	at(8);
	assert.ok(reads <= 2, `${reads} reads`);
	document.version++;
	at(8);
	assert.ok(reads > 5000, "an edit rebuilds the index");
});

test("a key press leaves reading the program's N labels to the pause after it", async () => {
	const subscriptions = [];
	nLabels.registerKaijuSenseNLabels({ subscriptions });
	registerKaijuSenseFork({ subscriptions });
	const document = host.makeTextDocument(Array.from({ length: 5000 }, (_, index) => `N${index} G1 X1.`).join("\n") + "\nGOTO 7", "typing.nc");
	const editor = await host.showEditor(document, 7);
	await host.waitFor(() => [...host.decorations.values()].some(({ ranges }) => ranges.length), "the markers");
	let reads = 0;
	const lineAt = document.lineAt;
	document.lineAt = line => { reads++; return lineAt.call(document, line); };
	document.version++;
	await host.fire("changeDocument", { document, contentChanges: [] });
	await host.fire("selection", { textEditor: editor, selections: editor.selections });
	assert.ok(reads <= 2, `${reads} reads`);
	await host.waitFor(() => reads > 5000, "the update after the pause");
	for (const item of subscriptions) item?.dispose?.();
});

test("Chronoblade marks totals and sections with untimed operations", () => {
	const fs = require("node:fs"), vm = require("node:vm");
	const text = fs.readFileSync(require.resolve("../src/kaijuChronoblade/webview.js"), "utf8").replace(/\r\n/g, "\n");
	const context = vm.createContext({ vscode: require("./helpers").vscode, escapeHtml: String, formatVirtualSignificant: String, formatVirtualTime: value => `${value} s`,
		formatChronobladeMetricTime: value => `${value} s`, renderMetric: (...parts) => parts.join("|") });
	for (const [name, indent] of [["renderVirtualSectionTime", "\t\t"], ["renderTotalMetric", ""]]) {
		const start = text.indexOf(`\n${indent}function ${name}(`);
		vm.runInContext(text.slice(start, text.indexOf(`\n${indent}}`, start) + indent.length + 2), context);
	}
	assert.match(context.renderTotalMetric({ totalTimeSeconds: 0, unknownTimeRows: 2 }), /^Known time\|0 s\|2 operations KAIJU can't time are not included/);
	assert.equal(context.renderTotalMetric({ totalTimeSeconds: 5, unknownTimeRows: 0 }), "Total|5 s");
	assert.match(context.renderVirtualSectionTime(0, 1), /1 untimed operation not included.*0 s \+ \?/);
	assert.doesNotMatch(context.renderVirtualSectionTime(0, 0), /\?/);
	assert.match(text, /hideZeroTimeLabelsInput\.checked && !row\.labelUnknownTimeRows/);
});

test("Alert flags every unbalanced bracket and parenthesis, where it is", () => {
	const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
	const found = line => {
		let diagnostics = [];
		updateDiagnostics(makeDocument(`#1=1.\n${line}`, { uri: `balance-${line}` }), { set: (uri, value) => { diagnostics = value; }, delete() {} });
		return diagnostics.filter(item => / is not closed | has no opening /.test(item.message))
			.map(item => `${item.message.split(" ").slice(0, 2).join(" ")} ${item.range.start.character}`);
	};
	const cases = [
		["())", "Closing parenthesis 2"],
		["()) ", "Closing parenthesis 2"],
		["(a))", "Closing parenthesis 3"],
		["()))", "Closing parenthesis 2", "Closing parenthesis 3"],
		[")", "Closing parenthesis 0"],
		[")(", "Closing parenthesis 0", "Opening parenthesis 1"],
		["(", "Opening parenthesis 0"],
		["((a)", "Opening parenthesis 0"],
		["(((", "Opening parenthesis 0", "Opening parenthesis 1", "Opening parenthesis 2"],
		["G1 X1. (a Y2. F1.", "Opening parenthesis 7"],
		["G1 X1. ((a) Y2. F1.", "Opening parenthesis 7"],
		["#1=[1.+2.", "Opening bracket 3"],
		["IF [#1 EQ 1 GOTO 10", "Opening bracket 3"],
		["G1 X[[1. F1.", "Opening bracket 4", "Opening bracket 5"],
		["G1 X1.] F1. (a", "Closing bracket 6", "Opening parenthesis 12"],
		["(()", "Opening parenthesis 0"],
		["(a", "Opening parenthesis 0"],
		["a)", "Closing parenthesis 1"],
		["G1 X1. (a)) Y2. F1.", "Closing parenthesis 10"],
		["G1 X[1.+2.]] F1.", "Closing bracket 11"],
		["G1 X[1.+[2.] F1.", "Opening bracket 4"],
		["#1=SIN[30.]]", "Closing bracket 11"],
		["#1=1.]+[2.", "Closing bracket 5", "Opening bracket 7"],
		["G1 X1. < ())", "Closing parenthesis 11"],
		["(BORE ]mm[)"], ["(a (b) c)"], ["O<a)b>"], ["G1 X[1.+[2.*[#1]]] F1. (ok)"],
		["()"], ["#1=(1.+2.)"], ["(a) G1 X1. (b)"], ["(a (G1 X9. F1.) b) G1 X5. F1."]
	];
	for (const [line, ...expected] of cases) assert.deepEqual(found(line), expected, line);

	// Not dependent on the separate "two sets of comment brackets" setting.
	const { configurationValues } = require("./helpers");
	const setting = "kaijuNC.alerts.multipleCommentParenthesisWarnings.enabled";
	configurationValues.set(setting, false);
	try {
		for (const [line, ...expected] of cases) assert.deepEqual(found(line), expected, `${line} with the setting off`);
	} finally {
		configurationValues.delete(setting);
	}
});
