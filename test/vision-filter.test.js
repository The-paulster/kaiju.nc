// Vision's Isolate. Its own file: the Vision panel is module state.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { vscode, makeDocument } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChosenLines, nameLines, numberLineRuns } = require("../src/kaijuVision/link");
const { loadRenderer, runVision } = require("./example-webview-harness");

const PROGRAM = [
	"O1", "G21 G90 G17", "G0 X0 Y0",
	"N10 (ROUGH)", "T1 M6", "G1 X10. F100.",
	"N20", "S2000 M3", "G1 Y10.",
	"N30 (FINISH)", "T2 M6", "G1 X20.",
	"M30"
].join("\n");
const ALL = [3, 6, 9, 12];

const select = (start, end, endCharacter = 0) => ({
	isEmpty: start === end && endCharacter === 0,
	start: new vscode.Position(start, 0), end: new vscode.Position(end, endCharacter), active: new vscode.Position(end, endCharacter)
});

function openPage(document, lineFilter) {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	const options = { ...getVisionOptions(document, { plane: "xy" }), showLabels: false };
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true, includeDecompositionData: true });
	const result = analyzeVisionRange(document, undefined, { ...options, executionTrace });
	numberLineRuns(result.rows, executionTrace.executionEntries);
	const page = runVision(loadRenderer("src/kaijuVision/webview.js", "renderVisionHtml")(document, "whole", options, Object.assign(result, { lineFilter })));
	page.sent = [];
	page.context.sent = page.sent;
	page.run = code => vm.runInContext(code, page.context);
	page.run("vscode.postMessage = message => sent.push(message); dualView = false; renderFrame();");
	// The 1-based lines of the moves drawn, after running `code`.
	page.shown = (code = "") => {
		page.run(code);
		page.flush();
		return JSON.parse(page.run(`(() => {
			const state = viewStateByKey.get("primary");
			return JSON.stringify(getVisibleProjectedData(getProjectedPlaneData(state.planeKey, planes[state.planeKey]), getVisibilityState()).rows.map(row => row.lineNumber));
		})()`));
	};
	page.only = (start, end, name = "it", uri = "") => page.shown(`setLineFilter(${JSON.stringify({ uri, start, end, name })})`);
	const text = id => page.get(id).hidden ? undefined : page.get(id).textContent;
	page.readout = () => text("filterReadout");
	page.problem = () => text("filterProblem");
	page.reported = () => JSON.stringify(page.sent.filter(message => message.type === "setLineFilter").map(message => message.lines ? [message.lines.start, message.lines.end] : "all"));
	return page;
}

test("the lines chosen are the selected ones, or the caret's N block", () => {
	const document = makeDocument(PROGRAM);
	const chosen = selection => getChosenLines({ document, selection });
	assert.deepEqual(chosen(select(4, 8)), { start: 4, end: 7 }, "a selection ending at the start of a line leaves it out");
	assert.deepEqual(chosen(select(5, 5, 3)), { start: 5, end: 5 });
	assert.deepEqual(chosen(select(7, 7)), { start: 6, end: 8 });
	assert.deepEqual(chosen(select(12, 12)), { start: 9, end: 12 });
	assert.equal(chosen(select(1, 1)), undefined, "before the first N block");
	assert.equal(getChosenLines({ document: makeDocument("G0 X1\nM30"), selection: select(0, 0) }), undefined);
	assert.equal(nameLines(document, { start: 6, end: 8 }), "N20");
	assert.equal(nameLines(document, { start: 6, end: 7 }), "lines 7–8");
	assert.equal(nameLines(document, { start: 6, end: 6 }), "line 7");
});

test("several selections and cursors choose their own lines", () => {
	const document = makeDocument(PROGRAM);
	const chosen = (...selections) => getChosenLines({ document, selection: selections[0], selections });
	assert.deepEqual(chosen(select(9, 13), select(5, 5)), { start: 5, end: 12, ranges: [{ start: 5, end: 5 }, { start: 9, end: 12 }] }, "in the program's order");
	assert.deepEqual(chosen(select(5, 5), select(11, 11)).ranges, [{ start: 5, end: 5 }, { start: 11, end: 11 }], "not their N blocks");
	assert.deepEqual(chosen(select(5, 5), select(6, 6), select(4, 6)), { start: 4, end: 6 }, "lines that touch are one part");
	assert.deepEqual(chosen(select(7, 7), select(7, 7)), { start: 6, end: 8 }, "two cursors on one line are one");
	const name = (...ranges) => nameLines(document, { ranges });
	assert.equal(name({ start: 3, end: 5 }, { start: 9, end: 12 }), "N10, N30");
	assert.equal(name({ start: 1, end: 1 }, { start: 6, end: 8 }), "N20, line 2");
	assert.equal(name({ start: 1, end: 1 }, { start: 3, end: 4 }), "lines 2, 4–5");
	assert.equal(name(...[0, 2, 4, 6, 8, 10].map(line => ({ start: line, end: line }))), "lines 1, 3, 5, 7 and 2 more");
});

test("Isolate draws several parts of the program without what is between them", () => {
	const page = openPage(makeDocument(PROGRAM));
	const isolate = (...ranges) => page.shown(`setLineFilter(${JSON.stringify({ uri: "", start: ranges[0].start, end: ranges.at(-1).end, ranges, name: "it" })})`);
	assert.deepEqual(isolate({ start: 3, end: 5 }, { start: 9, end: 12 }), [6, 12]);
	assert.deepEqual(isolate({ start: 3, end: 8 }, { start: 11, end: 12 }), [6, 9, 12], "other parts of the same extent");
	assert.deepEqual(isolate({ start: 0, end: 0 }, { start: 8, end: 8 }), [9], "one of them may have no moves");
	const isOn = page.run("(line => isLineOn({ start: 2, end: 20, ranges: [{ start: 2, end: 3 }, { start: 7, end: 7 }, { start: 11, end: 12 }, { start: 20, end: 20 }] }, line))");
	assert.deepEqual(Array.from({ length: 23 }, (_, line) => line).filter(line => isOn(line)), [2, 3, 7, 11, 12, 20]);
});

test("Isolate draws, lists and fits only those lines, until cleared", () => {
	const page = openPage(makeDocument(PROGRAM));
	assert.deepEqual(page.shown(), ALL);
	assert.equal(page.readout(), undefined);
	page.run("zoom = 5");
	assert.deepEqual(page.only(6, 8, "N20"), [9]);
	assert.equal(page.run("zoom"), 1);
	assert.equal(page.readout(), "Only N20 ×");
	assert.deepEqual(JSON.parse(page.run("JSON.stringify(currentTableRows.filter(row => row.type !== 'label').map(row => row.lineNumber))")), [8, 9]);
	assert.deepEqual(page.only(3, 8, "lines 4–9"), [6, 9], "another choice replaces it");
	assert.deepEqual(page.shown('document.getElementById("filterReadout").listeners.click()'), ALL);
	assert.equal(page.readout(), undefined);
	assert.equal(page.reported(), '[[6,8],[3,8],"all"]');
	assert.deepEqual(openPage(makeDocument(PROGRAM), { uri: "", start: 6, end: 8, name: "N20" }).shown(), [9], "a refreshed report is given its lines");
});

test("lines that would leave nothing to see change nothing and say why", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.only(6, 8, "N20");
	assert.deepEqual(page.only(0, 1, "lines 1–2"), [9]);
	assert.equal(page.problem(), "No moves on lines 1–2 in this report.");
	assert.deepEqual(page.shown('setLineFilter(undefined, "Select lines")'), [9]);
	assert.equal(page.problem(), "Select lines");
	assert.equal(page.readout(), "Only N20 ×");
	assert.equal(page.reported(), "[[6,8]]");
	assert.deepEqual(page.only(3, 5, "N10"), [6]);
	assert.equal(page.problem(), undefined);
});

test("the Tools and WCS lists apply as well", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.run(`var inputs = document.querySelectorAll("[data-visibility-tool]"); inputs.find(input => input.value === "T2").checked = false;`);
	assert.deepEqual(page.shown("render()"), [3, 6, 9]);
	assert.deepEqual(page.only(6, 11, "lines 7–12"), [9]);
	assert.deepEqual(page.only(11, 11, "line 12"), [9]);
	assert.equal(page.problem(), "The Tools or WCS list hides line 12.");
	assert.deepEqual(page.shown('inputs.find(input => input.value === "T2").checked = true; render()'), [9, 12]);
});

test("every pass of a looped line shows", () => {
	const page = openPage(makeDocument("#1=0\nWHILE[#1LT3]DO1\nG1 X[#1+1] F100.\nG1 Y[#1+1]\n#1=#1+1\nEND1\nM30"));
	assert.deepEqual(page.only(2, 2), [3, 3, 3]);
});

test("an N block has the moves of the subprograms it calls", () => {
	const page = openPage(makeDocument("O1\nN10 G0 X1.\nM98 P100 L2\nN20 G0 X9.\nM98 P200\nM30\nO100\nG91 G1 X5. F100.\nM98 P200\nG90\nM99\nO200\nG91 G1 Y1. F100.\nG90\nM99"));
	assert.deepEqual(page.shown(), [2, 8, 13, 8, 13, 4, 13]);
	assert.deepEqual(page.only(1, 2, "N10"), [2, 8, 13, 8, 13], "also from calls in calls");
	assert.deepEqual(page.only(3, 5, "N20"), [4, 13]);
	assert.deepEqual(page.only(6, 10, "O100"), [8, 13, 8, 13]);
	assert.deepEqual(page.only(11, 14, "O200"), [13, 13, 13]);
});

test("a selection in another file shows the moves run from it, and the calling line all of them", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-filter-"));
	try {
		const main = "O1\nG0 X5.\nM98 P1000\nM30";
		fs.writeFileSync(path.join(folder, "O1000.nc"), "O1000\nG1 X1. F100.\nG1 X2.\nM99\n");
		fs.writeFileSync(path.join(folder, "main.nc"), main);
		const page = openPage(makeDocument(main, { fsPath: path.join(folder, "main.nc") }));
		assert.equal(page.shown().length, 3);
		assert.equal(page.only(2, 2).length, 2);
		assert.equal(page.only(1, 1, "line 2", page.run("data.rows.find(row => row.external).external.uri")).length, 1);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});

test("a C-axis reset connector is hidden with its line", () => {
	const document = makeDocument("G18\nG0 X40. Z20.\nM45\nG0 C90.\nM46\nG1 Z10. F100.\nM30");
	const { positionEvents } = analyzeVisionRange(document, undefined, { machineMode: "lathe", xAxisMode: "diameter" });
	assert.deepEqual(positionEvents.map(event => event.lineNumber), [5]);
});

test("the panel answers with the editor's lines and follows them through edits", async () => {
	const posted = [];
	let receive;
	const webview = { html: "", onDidReceiveMessage: handler => { receive = handler; }, postMessage: async message => posted.push(message) };
	vscode.window.createWebviewPanel = () => ({ webview, onDidDispose() {}, reveal() {} });
	await host.activate();
	const document = host.makeTextDocument(PROGRAM, "filter.nc");
	const editor = await host.showEditor(document, 0);
	await vscode.commands.executeCommand("kaijuNC.vision");
	await receive({ type: "visionReady" });
	const ask = async () => { await receive({ type: "getChosenLines" }); return posted.filter(message => message.type === "chosenLines").at(-1); };
	const filter = () => JSON.parse(webview.html.match(/id="vision-data"[^>]*>([\s\S]*?)<\/script>/)[1]).lineFilter;
	const refresh = () => receive({ type: "setVisionAnalysis", options: { analysisMode: "asWritten" } });
	assert.match((await ask()).problem, /Select lines/);

	editor.selection = select(7, 7);
	const { lines } = await ask();
	assert.deepEqual(lines, { uri: "", start: 6, end: 8, name: "N20" });
	await receive({ type: "setLineFilter", lines });
	editor.selection = select(0, 0);
	document.version++;
	await host.fire("changeDocument", { document, contentChanges: [{ range: new vscode.Range(1, 0, 1, 0), text: "(ONE)\n(TWO)\n" }] });
	await refresh();
	assert.deepEqual([filter().start, filter().end], [8, 10]);

	editor.selections = [select(11, 13), select(7, 7)];
	const parts = (await ask()).lines;
	assert.equal(document.lineCount, 13);
	assert.deepEqual(parts, { uri: "", start: 7, end: 12, ranges: [{ start: 7, end: 7 }, { start: 11, end: 12 }], name: "lines 8, 12–13" });
	await receive({ type: "setLineFilter", lines: parts });
	document.version++;
	await host.fire("changeDocument", { document, contentChanges: [{ range: new vscode.Range(9, 0, 9, 0), text: "(NEW)\n" }] });
	await refresh();
	assert.deepEqual(filter().ranges, [{ start: 7, end: 7 }, { start: 12, end: 12 }], "each part follows the edits");

	await receive({ type: "setLineFilter", lines: undefined });
	await refresh();
	assert.equal(filter(), undefined);
	await receive({ type: "setLineFilter", lines });
	await vscode.commands.executeCommand("kaijuNC.vision");
	assert.equal(filter(), undefined, "running Vision again shows everything");

	editor.selection = select(5, 9);
	document.version++;
	assert.match((await ask()).problem, /edited/);
	for (const item of host.context.subscriptions) item?.dispose?.();
});
