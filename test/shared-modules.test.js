// Shared text, number and position helpers, through the features that use them.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const { getAngleBracketRanges, maskProtectedRanges } = require("../src/MetaTextRanges");
const { buildAliasEntries } = require("../src/MetaMacroEngine");
const { formatHumanNumber, formatHumanPosition, formatHumanTime } = require("../src/MetaHumanFormat");
const { getToolRanges } = require("../src/MetaToolModel");
const { getMotionOptions } = require("../src/MetaMachineMode");
const { createReportSource } = require("../src/MetaReportSource");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { getAliasModeState } = require("../src/kaijuAlias");
const { formatDocumentText, getFormattingOptions, makeFormatEdits } = require("../src/kaijuReconstructor/formatter");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute" };

test.before(() => host.activate());
test.after(() => { for (const item of host.context.subscriptions) item?.dispose?.(); });

test("a < in one comment and a > in another don't hide the code between them", () => {
	const line = "(TOL <0.02) G1 X10. F100. (WALL >3)";
	assert.equal(maskProtectedRanges(line).trim(), "G1 X10. F100.");
	assert.deepEqual(getAngleBracketRanges("(<-- OP 2) G0 X50. (-->)"), []);
	assert.deepEqual(getAngleBracketRanges("G0 <N(1)> X5. (A) <B>"), [{ start: 3, end: 8 }, { start: 18, end: 20 }]);
	assert.deepEqual(getAngleBracketRanges("G0 (OPEN <A> X5."), [{ start: 9, end: 11 }], "a comment that never ends isn't one");
	const document = makeDocument(`G90 G0 X0. Y0.\n${line}\nG1 Y5.\nM30`);
	const ends = analyzeVisionRange(document, undefined, { ...MILL, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }).rows.filter(row => row.type === "motion").map(row => [row.end.x, row.end.y]);
	assert.deepEqual(ends, [[10, 0], [10, 5]]);
});

test("a comment with only a macro number names nothing", () => {
	assert.deepEqual(buildAliasEntries(makeDocument("#10=3.\n#100=5. (#100)\nG90 G0 X#10 Y#100\nM30")).filter(entry => entry.alias), []);
	assert.deepEqual(buildAliasEntries(makeDocument("(#100 DEPTH)\nG0 Z#100")).map(entry => [entry.macro, entry.alias]), [["#100", "depth"]]);
});

test("a time is rounded before it is split into minutes, and zero has no sign", () => {
	assert.deepEqual([119.96, 3599.97, 59.996, 59.994, 125.4, 12.345].map(formatHumanTime), ["2 min 0.0 s", "60 min 0.0 s", "1 min 0.0 s", "59.99 s", "2 min 5.4 s", "12.35 s"]);
	const places = { minimumDecimalPlaces: 3, maximumDecimalPlaces: 3 };
	assert.equal(formatHumanPosition({ x: 10 * Math.cos(1.5 * Math.PI), y: -10 }, places), "X0.000 Y-10.000");
	assert.deepEqual([[-0.0004, 3, 3], [-0.0004, 0, 3], [-0.2, 0, 0], [-0.0006, 3, 3], [-0.5, 0, 3]].map(([value, minimumDecimalPlaces, maximumDecimalPlaces]) => formatHumanNumber(value, { minimumDecimalPlaces, maximumDecimalPlaces })),
		["0.000", "0.", "0.", "-0.001", "-0.5"]);
});

test("a tool change on a deleted block changes no tool, also in As written", () => {
	const document = makeDocument("T1 M6\nG0 X0. Y0. Z10.\nG1 X10. F100.\n/T2 M6\nG1 X20.\n/2 T3 M6\nM30");
	const tools = options => getToolRanges(document, { ...MILL, ...options }).map(range => range.tool);
	assert.deepEqual([tools({ blockDelete: true }), tools({})], [["T1"], ["T1", "T2", "T3"]]);
	configurationValues.set("kaijuNC.machineProfiles.blockDelete", true);
	try {
		assert.deepEqual(getToolRanges(document, getMotionOptions(document)).map(range => range.tool), ["T1"]);
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.blockDelete");
	}
	const rows = analyzeVisionRange(document, undefined, { ...MILL, blockDelete: true }).rows.filter(row => row.type === "motion");
	assert.deepEqual([...new Set(rows.map(row => row.tool))], ["T1"]);
});

test("T0 on a lathe is no tool: it cancels the offset where the turret is", () => {
	const document = makeDocument("#1=5\nT0101\nG0 X50. Z2.\nG53 G0 X0. Z0. T0\nM1\nT0202\nG0 X50.\nT0000\nT[#1*0]\nM30");
	const spans = options => getToolRanges(document, options).map(({ tool, startLine, endLine }) => [tool, startLine, endLine]);
	for (const machineMode of ["latheDiameter", "latheRadius"]) assert.deepEqual(spans({ ...MILL, machineMode }), [["T0101", 1, 4], ["T0202", 5, 9]]);
	assert.deepEqual(spans(MILL).map(([tool]) => tool).slice(0, 4), ["T0101", "T0", "T0202", "T0000"], "a mill's T0 empties the spindle");
	assert.equal(getToolRanges(document).length, 5, "nor is it left out where the machine isn't known");
	const rows = analyzeVisionRange(document, undefined, { ...MILL, machineMode: "latheDiameter", executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true }) }).rows;
	assert.equal(rows.find(row => row.lineNumber === 4 && row.type === "motion").tool, "T0101");
});

test("numbers Alias had to leave are found and told", async () => {
	const source = "(#100 = PART X)\n(#101 = PART Y)\n#100=5.\n#101=6.\nG1X#100Y#101F100.\nM30";
	const document = host.makeTextDocument(source, "compact.nc");
	const editor = await host.showEditor(document, 0);
	const messages = [];
	const { showInformationMessage } = vscode.window;
	vscode.window.showInformationMessage = async message => { messages.push(message); };
	try {
		let text;
		editor.edit = async build => {
			build({ replace: (range, value) => { text = value; } });
			const { lineAt, lineCount, getText } = makeDocument(text);
			Object.assign(document, { lineAt, lineCount, getText, version: 2 });
			return true;
		};
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.match(text, /^#part_x=5\.\n#part_y=6\.\nG1X#100Y#101F100\.$/m);
		const next = host.makeTextDocument(text, "next.nc");
		assert.equal(getAliasModeState(next).mode, "mixed");
		assert.deepEqual(getAliasModeState(next).numericOccurrences.map(({ text: number, lineNumber }) => [number, lineNumber]), [["#100", 4], ["#101", 4]]);
	} finally {
		vscode.window.showInformationMessage = showInformationMessage;
	}
	assert.match(messages[0], /Toggled numbers to aliases\. 2 kept their numbers, .*: line 5\. Reconstructor adds the spaces\.$/);
});

// The lines of a report on lines 3 to 6 (from 1) after an edit, as VS Code reports it.
function afterEdit([startLine, startCharacter, endLine, endCharacter], text, selected = [2, 5]) {
	const lines = ["A1", "B2", "C3", "D4", "E5", "F6", "G7", "H8"];
	const source = createReportSource();
	const document = makeDocument(lines.join("\n"));
	source.capture({ document, selection: { isEmpty: false, start: { line: selected[0], character: 0 }, end: { line: selected[1], character: 2 } } });
	const joined = [...lines.slice(0, startLine), lines[startLine].slice(0, startCharacter) + text + lines[endLine].slice(endCharacter), ...lines.slice(endLine + 1)].join("\n");
	const next = makeDocument(joined, { uri: document.uri.toString() });
	source.noteEdit({ document: Object.assign(document, { lineCount: next.lineCount, lineAt: next.lineAt, getText: next.getText }), contentChanges: [{ range: new vscode.Range(startLine, startCharacter, endLine, endCharacter), text }] });
	const { start, end } = source.getSelectedRange(document);
	return source.isDeleted() ? "deleted" : joined.split("\n").slice(start.line, end.line + 1).join(" ");
}

test("a report on selected lines keeps to them when lines at its edges are deleted", () => {
	for (const [change, text, expected] of [
		[[5, 0, 6, 0], "", "C3 D4 E5"], [[4, 2, 5, 2], "", "C3 D4 E5"], [[2, 0, 3, 0], "", "D4 E5 F6"], [[1, 0, 2, 0], "", "C3 D4 E5 F6"],
		[[4, 0, 7, 0], "", "C3 D4"], [[1, 0, 4, 0], "", "E5 F6"], [[4, 1, 6, 0], "", "C3 D4 EG7"], [[4, 0, 6, 0], "X\n", "C3 D4 X"], [[5, 0, 6, 0], "X\nY\n", "C3 D4 E5 X Y"],
		[[2, 0, 6, 0], "", "deleted"], [[1, 2, 5, 2], "", "deleted"], [[1, 1, 7, 0], "", "deleted"], [[1, 0, 7, 0], "", "deleted"], [[2, 0, 6, 0], "X\n", "X"], [[2, 0, 5, 1], "", "6"], [[2, 0, 5, 2], "", "deleted"]
	]) assert.equal(afterEdit(change, text), expected, JSON.stringify([change, text]));
	assert.equal(afterEdit([6, 2, 7, 2], "", [7, 7]), "deleted", "the last line of the program");
	assert.equal(afterEdit([5, 0, 6, 0], ""), "C3 D4 E5");
});

test("Reconstructor's edits give its text, and keep every line's place when % lines are added", () => {
	const program = "O1\nG0X1Y2\n\nG1X3(A)F5.\nM30";
	for (const newline of ["\n", "\r\n"]) for (const top of ["", "\n", "\n\n", "%\n", "\n%\n", " \n"]) for (const bottom of ["", "\n", "\n\n", "\n%", "\n%\n", "\n%;\n\n"]) for (const autoSemicolon of [false, true]) for (const addPercentDelimiters of [true, false]) {
		const text = (top + program + bottom).replaceAll("\n", newline);
		const lines = text.split(newline);
		const offsetAt = ({ line, character }) => lines.slice(0, line).join(newline).length + (line ? newline.length : 0) + character;
		const document = { ...makeDocument(""), getText: () => text };
		const formatted = formatDocumentText(text, getFormattingOptions(document, { addPercentDelimiters, autoSemicolon }));
		// From the bottom up, as VS Code makes and reports them.
		const edits = makeFormatEdits(document, formatted).reverse();
		const result = edits.reduce((whole, { range, text: next }) => whole.slice(0, offsetAt(range.start)) + next + whole.slice(offsetAt(range.end)), text);
		assert.equal(result, formatted, JSON.stringify([text, autoSemicolon, addPercentDelimiters]));

		const source = createReportSource();
		const [first, last] = [lines.indexOf("G0X1Y2"), lines.indexOf("G1X3(A)F5.")];
		const after = makeDocument("x");
		const afterLines = formatted.split(newline);
		Object.assign(after, { lineCount: afterLines.length, lineAt: line => ({ text: afterLines[line] }) });
		source.capture({ document: after, selection: { isEmpty: false, start: { line: first, character: 0 }, end: { line: last, character: 3 } } });
		source.noteEdit({ document: after, contentChanges: edits });
		const { start, end } = source.getSelectedRange(after);
		assert.match(afterLines[start.line], /^G00 X1/, JSON.stringify([text, addPercentDelimiters]));
		assert.match(afterLines[end.line], /^G01 X3/, JSON.stringify([text, addPercentDelimiters]));
	}
});

test("Rangefinder and Sense know a label after a block skip, and no parameter written by G10 L52", async () => {
	const { buildLabelReferenceDecorations } = require("../src/kaijuSense/nLabels");
	const document = host.makeTextDocument("O1\nIF[#1EQ1]GOTO20\nGOTO1320\nN10 G0 X0.\nN 15 G0 X1.\n/N20 G0 X5.\nG10 L52\nN1320 P1 R1000\nG11\nN30 G1 X1.\nM30", "labels.nc");
	assert.deepEqual(buildLabelReferenceDecorations(document).map(({ range }) => range.start.line), [5]);

	const { quickPick } = host.ui;
	const editor = await host.showEditor(document, 0);
	let labels;
	let step = 0;
	host.ui.quickPick = items => {
		if (step++ === 0) return items.find(item => item.rangefinderAction === "labels");
		labels ||= items.map(item => item.label);
		return items.find(item => item.label === (step === 2 ? "N10" : "N20"));
	};
	try {
		await vscode.commands.executeCommand("kaijuNC.rangefinder");
	} finally {
		host.ui.quickPick = quickPick;
	}
	assert.deepEqual(labels, ["N10", "N15", "N20", "N30"]);
	assert.deepEqual([editor.selection.start.line, editor.selection.end.line], [3, 5]);
});
