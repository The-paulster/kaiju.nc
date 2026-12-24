// Linking between Vision's moves and the editor's lines. Its own file: the Vision
// panel is module state.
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
const { buildExecutionTrace, getLineOccurrence } = require("../src/MetaExecutionTrace");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { changeCursorLines, numberLineRuns, makeLinkTarget } = require("../src/kaijuVision/link");
const { selectOccurrence, getSelectedOccurrence } = require("../src/kaijuSense/occurrence");
const { loadRenderer, runVision } = require("./example-webview-harness");

// Three passes over the same X-Y path, each deeper. Line 5 (index 4) moves X.
const PASSES = "#1=0\nG0 X0 Y0 Z5.\nWHILE[#1LT3]DO1\nG1 Z[-#1] F100.\nG1 X40.\nG1 X0\n#1=#1+1\nEND1\nG0 Z50.\nM30";

function analyze(document) {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	const options = getVisionOptions(document, { plane: "xy" });
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true, includeDecompositionData: true });
	const result = analyzeVisionRange(document, undefined, { ...options, executionTrace: trace });
	numberLineRuns(result.rows, trace.executionEntries);
	return { options, trace, result };
}

function openPage(document, { asWritten = false } = {}) {
	const { options, result } = analyze(document);
	if (asWritten) result.rows = analyzeVisionRange(document, undefined, options).rows;
	const page = runVision(loadRenderer("src/kaijuVision/webview.js", "renderVisionHtml")(document, "whole", { ...options, showLabels: false }, result));
	page.sent = [];
	page.context.sent = page.sent;
	const run = code => vm.runInContext(code, page.context);
	run("vscode.postMessage = message => sent.push(message); dualView = false; endpointsInput.checked = false; labelsInput.checked = false; renderFrame();");
	page.linked = (target, stale = false) => {
		page.context.target = target && { occurrences: {}, ...target };
		run(`setLinkTarget(target, ${stale})`);
		page.flush();
		return JSON.parse(run(`(() => {
			const state = viewStateByKey.get("primary");
			const link = getSceneLink(getVisibleProjectedData(getProjectedPlaneData(state.planeKey, planes[state.planeKey]), getVisibilityState()));
			const read = rows => rows.map(row => row.lineNumber - 1 + "/" + row.lineRun);
			return JSON.stringify(link ? { bright: read(link.bright), faint: read(link.faint) } : {});
		})()`));
	};
	// Clicks a program point in the X-Y view.
	page.click = (x, y, keys = {}) => {
		page.sent.length = 0;
		run(`(() => {
			const { bounds } = viewStateByKey.get("primary");
			const event = { clientX: (${x} - bounds.minX) / bounds.width * 400, clientY: (-${y} - bounds.minY) / bounds.height * 300, ...${JSON.stringify(keys)} };
			linkPress = { x: event.clientX, y: event.clientY };
			openRowAt(event, viewer, "primary");
		})()`);
		page.flush();
		const message = page.sent.find(item => item.type === "openVisionMove");
		return message && `${message.lineNumber}/${message.run}`;
	};
	// Ctrl+click: the line it adds, the one it takes out, or the line of a plain click.
	page.ctrlClick = (x, y) => {
		const opened = page.click(x, y, { ctrlKey: true });
		const { add, run: pass, remove } = page.sent.find(item => item.type === "changeVisionLines") || {};
		return opened || [add === undefined ? "" : `+${add}/${pass}`, remove === undefined ? "" : `-${remove}`].join("");
	};
	page.run = run;
	return page;
}

test("each move knows which run of its line it belongs to, as Sense counts them", () => {
	const document = makeDocument("#1=0\nWHILE[#1LT4]DO1\nIF[#1EQ2]THEN G1 X[#1] F100.\n#1=#1+1\nEND1\nG1 X9.\nM30");
	const { result } = analyze(document);
	const row = result.rows.find(item => item.lineNumber === 3);
	assert.deepEqual([row.lineRun, row.lineRuns], [2, 4], "passes that moved nothing are counted");
	const passive = buildExecutionTrace(document, { recordPath: true });
	const { occurrence, count } = getLineOccurrence(passive, 2, 2);
	assert.deepEqual([row.lineRun, row.lineRuns], [occurrence, count]);
	const last = result.rows.find(item => item.lineNumber === 6);
	assert.deepEqual([last.lineRun, last.lineRuns], [0, 1]);
});

test("a move of another file belongs to its own line and to the calling line", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-link-"));
	try {
		const main = "O1\n#1=0\nWHILE[#1LT2]DO1\nM98 P1000 L2\n#1=#1+1\nEND1\nM30";
		fs.writeFileSync(path.join(folder, "O1000.nc"), "O1000\nG91 G1 X1. F100.\nG90\nM99\n");
		fs.writeFileSync(path.join(folder, "main.nc"), main);
		const { result } = analyze(makeDocument(main, { fsPath: path.join(folder, "main.nc") }));
		const moves = result.rows.filter(row => row.external && row.type === "motion");
		assert.deepEqual(moves.map(row => [row.lineNumber - 1, row.lineRun, row.lineRuns]), [[3, 0, 2], [3, 0, 2], [3, 1, 2], [3, 1, 2]]);
		assert.deepEqual(moves.map(row => [row.external.lineNumber, row.externalRun, row.externalRuns]), [[1, 0, 4], [1, 1, 4], [1, 2, 4], [1, 3, 4]]);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});

test("a modal call's moves belong to the lines that made them", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-link-"));
	try {
		const main = "O1\nG90 G66 P9010\nG0 X10.\nX20.\nG67\nM30";
		fs.writeFileSync(path.join(folder, "O9010.nc"), "O9010\nG1 Z-1. F100.\nG0 Z5.\nM99\n");
		fs.writeFileSync(path.join(folder, "main.nc"), main);
		const { result } = analyze(makeDocument(main, { fsPath: path.join(folder, "main.nc") }));
		const moves = result.rows.filter(row => row.type === "motion");
		assert.deepEqual(moves.map(row => [row.lineNumber - 1, row.lineRun, row.external?.lineNumber, row.externalRun]), [
			[2, 0, undefined, undefined], [2, 0, 1, 0], [2, 0, 2, 0],
			[3, 0, undefined, undefined], [3, 0, 1, 1], [3, 0, 2, 1]
		]);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});

test("the caret's line and the chosen occurrence are the link target", () => {
	const document = makeDocument(PASSES);
	const at = (start, end = start, endCharacter = 0) => ({ document, selection: { isEmpty: start === end, start: { line: start }, end: { line: end, character: endCharacter }, active: { line: end } } });
	selectOccurrence(document, 4, 2);
	assert.deepEqual(makeLinkTarget(at(4), document), { start: 4, end: 4, occurrences: { 4: 2 } });
	assert.deepEqual(makeLinkTarget(at(3, 5), document), { start: 3, end: 4, occurrences: { 4: 2 } }, "a selection ending at the start of a line leaves it out");
	assert.deepEqual(makeLinkTarget(at(3, 5, 2), document).end, 5);
	const other = makeDocument("G0 X0", { uri: "other.nc" });
	assert.deepEqual(makeLinkTarget(at(4), other), { uri: "test.nc", start: 4, end: 4, occurrences: {} });
});

test("several cursors and selections are one link target", () => {
	const document = makeDocument(PASSES);
	const at = (start, end = start) => ({ isEmpty: start === end, start: { line: start }, end: { line: end, character: 0 }, active: { line: end } });
	const target = (...selections) => makeLinkTarget({ document, selection: selections[0], selections }, document);
	selectOccurrence(document, 5, 1);
	assert.deepEqual(target(at(8), at(4, 6)), { start: 4, end: 8, ranges: [{ start: 4, end: 5 }, { start: 8, end: 8 }], occurrences: { 5: 1 } });
	assert.deepEqual(target(at(5), at(4)), { start: 4, end: 5, occurrences: { 5: 1 } });

	const page = openPage(document);
	const ranges = lines => lines.map(line => ({ start: line, end: line }));
	const several = lines => page.linked({ start: lines[0], end: lines.at(-1), ranges: ranges(lines) });
	assert.deepEqual(several([1, 4]), { bright: ["1/0", "4/0"], faint: ["4/1", "4/2"] }, "not the lines between");
	assert.equal(page.get("linkReadout").textContent, "L2, L5");
	several([1, 3, 5, 8]);
	assert.equal(page.get("linkReadout").textContent, "L2, L4, L6 +1");
	page.click(20, 30);
	assert.deepEqual(several([1, 3, 5, 8]), {}, "cleared marks stay cleared");
	assert.notDeepEqual(several([1, 4, 5, 8]), {}, "until other lines are chosen, though from and to the same");
});

test("Ctrl+click adds a move to the marked ones or takes it out", () => {
	const page = openPage(makeDocument("G17 T1 M6\nG1 X10. F100.\nY10.\nX0\nY0\nM30"));
	assert.equal(page.ctrlClick(5, 0), "1/0", "with nothing marked it is a plain click");
	assert.equal(page.ctrlClick(10, 5), "+2/0", "also before the editor has answered");
	page.linked({ start: 9, end: 9 });
	assert.equal(page.ctrlClick(5, 0), "1/0", "a cursor on a line with nothing drawn doesn't count");
	page.linked({ start: 1, end: 2 });
	assert.equal(page.ctrlClick(5, 10), "+3/0");
	assert.equal(page.ctrlClick(10, 5), "-2");
	page.linked({ start: 1, end: 1 });
	assert.equal(page.ctrlClick(5, 5), "", "empty space");
	assert.equal(page.get("linkReadout").hidden, false, "leaves the marks");
	assert.equal(page.ctrlClick(5, 0), "", "an editor always has a cursor");
	assert.equal(page.get("linkReadout").hidden, true, "so taking out the last line clears the marks");
	assert.equal(page.ctrlClick(5, 10), "3/0", "and the next one starts again");
	page.linked({ start: 3, end: 3 });
	assert.equal(page.click(5, 0, { metaKey: true }), undefined, "Cmd does the same");
	assert.equal(page.sent.find(item => item.type === "changeVisionLines").add, 1);
});

test("Ctrl+click again at one place steps through the moves that overlap there", () => {
	const page = openPage(makeDocument(PASSES));
	const mark = (lines, occurrences = {}) => page.linked({ start: lines[0], end: lines.at(-1), occurrences, ranges: lines.map(line => ({ start: line, end: line })) });
	mark([1, 8]);
	assert.equal(page.ctrlClick(20, 0), "+4/0");
	mark([1, 4, 8]);
	assert.equal(page.ctrlClick(20, 0), "+5/0-4");
	mark([1, 5, 8]);
	assert.equal(page.ctrlClick(20, 0), "+4/1-5");
	mark([1, 4, 8], { 4: 1 });
	assert.equal(page.ctrlClick(20, 0), "+5/1-4");
	mark([1, 5, 8], { 5: 2 });
	page.run("linkClick.key = [5, 2, ''].join(' ')");
	assert.equal(page.ctrlClick(20, 0), "-5", "then to none");
	mark([1, 8]);
	assert.equal(page.ctrlClick(20, 0), "+4/0", "and begins again");
});

test("lines are added to and taken out of the editor's selections", () => {
	const { Selection, Position } = vscode;
	const caret = line => new Selection(new Position(line, 0), new Position(line, 0));
	const lines = (start, end) => new Selection(new Position(start, 0), new Position(end, 0));
	const read = selections => selections.map(({ start, end }) => [start.line, start.character, end.line, end.character].join(" "));
	const change = (selections, what) => read(changeCursorLines(selections, what));
	assert.deepEqual(change([caret(2)], { add: 5 }), ["5 0 5 0", "2 0 2 0"], "the new one is the main cursor");
	assert.deepEqual(change([lines(2, 6)], { add: 5 }), ["2 0 6 0"], "already there");
	assert.deepEqual(change([caret(2), caret(5)], { remove: 2 }), ["5 0 5 0"]);
	assert.deepEqual(change([caret(2), caret(5)], { add: 7, remove: 5 }), ["7 0 7 0", "2 0 2 0"]);
	assert.deepEqual(change([lines(2, 8)], { remove: 4 }), ["2 0 4 0", "5 0 8 0"], "out of the middle of a selection");
	assert.deepEqual(change([lines(2, 8)], { remove: 2 }), ["3 0 8 0"]);
	assert.deepEqual(change([lines(2, 8)], { remove: 7 }), ["2 0 7 0"], "its last line");
	assert.deepEqual(change([lines(2, 8)], { remove: 8 }), ["2 0 8 0"], "it ends before line 8");
	assert.deepEqual(change([caret(2)], { remove: 2 }), []);
});

test("a looped line's chosen pass is bright and its others faint", () => {
	const page = openPage(makeDocument(PASSES));
	assert.deepEqual(page.linked({ start: 4, end: 4 }), { bright: ["4/0"], faint: ["4/1", "4/2"] });
	assert.deepEqual(page.linked({ start: 4, end: 4, occurrences: { 4: 2 } }), { bright: ["4/2"], faint: ["4/0", "4/1"] });
	assert.equal(page.get("linkReadout").textContent, "L5 · 3/3");
	assert.deepEqual(page.linked({ start: 4, end: 4, occurrences: { 4: 9 } }).bright, ["4/2"], "clamped, as Sense does");
	assert.deepEqual(page.linked({ start: 4, end: 5, occurrences: { 5: 1 } }), { bright: ["4/0", "5/1"], faint: ["4/1", "4/2", "5/0", "5/2"] });
	assert.deepEqual(page.linked({ start: 0, end: 0 }), { bright: [], faint: [] });
	assert.equal(page.get("linkReadout").hidden, true);
	assert.deepEqual(page.linked({ start: 0, end: 9 }), { bright: [], faint: [] }, "selecting every move marks none");
	assert.deepEqual(page.linked({ uri: "elsewhere.nc", start: 4, end: 4 }), { bright: [], faint: [] });
});

test("as-written motion marks a line's moves without passes", () => {
	const page = openPage(makeDocument(PASSES), { asWritten: true });
	const link = page.linked({ start: 4, end: 4, occurrences: { 4: 2 } });
	assert.equal(link.bright.length, 1);
	assert.deepEqual(link.faint, []);
	assert.equal(page.get("linkReadout").textContent, "L5");
});

test("edits pause the link until the report is current", () => {
	const page = openPage(makeDocument(PASSES));
	assert.deepEqual(page.linked(undefined, true), {});
	assert.equal(page.get("linkReadout").textContent, "Program edited");
	assert.equal(page.click(20, 0), undefined);
	page.get("live").checked = true;
	page.run("renderFrame()");
	assert.equal(page.get("linkReadout").hidden, true, "Live catches up by itself");
});

test("clicking again at one place steps through the moves that overlap there", () => {
	const page = openPage(makeDocument(PASSES));
	const clicks = Array.from({ length: 7 }, () => page.click(20, 0));
	assert.deepEqual(clicks, ["4/0", "5/0", "4/1", "5/1", "4/2", "5/2", "4/0"]);
	assert.equal(page.click(20, 30), undefined, "nothing there");
	page.run("linkPress = { x: -100, y: -100 }");
	page.sent.length = 0;
	page.run("openRowAt({ clientX: 0, clientY: 0 }, viewer, 'primary')");
	assert.deepEqual(page.sent, [], "the end of a drag is not a click");
});

test("clicking empty space clears the marks until something else is chosen", () => {
	const page = openPage(makeDocument(PASSES));
	const target = { start: 4, end: 4 };
	const isMarked = () => page.get("linkReadout").hidden === false;
	const clear = () => { assert.equal(page.click(20, 30), undefined); assert.equal(isMarked(), false); };
	page.linked(target);
	assert.equal(isMarked(), true);
	clear();
	assert.deepEqual(page.linked(target), {}, "moving along the same line keeps them cleared");
	assert.deepEqual(page.linked({ start: 5, end: 5 }).bright, ["5/0"], "another line");
	clear();
	assert.deepEqual(page.linked({ start: 5, end: 5, occurrences: { 5: 1 } }).bright, ["5/1"], "another occurrence");
	clear();
	assert.equal(page.click(20, 0), "4/0");
	assert.deepEqual(page.linked({ start: 5, end: 5, occurrences: { 5: 1 } }).bright, ["5/1"], "a clicked move, though its line was already the target");
	clear();
	page.linked(undefined, true);
	assert.deepEqual(page.linked({ start: 5, end: 5 }), {}, "an edit forgets the occurrence but leaves them cleared");
	const saved = () => page.run("vscode.getState().clearedLinkPlace");
	assert.equal(saved(), "5 5 ", "a Live refresh keeps them cleared");
	assert.deepEqual(page.linked({ start: 4, end: 4 }).bright, ["4/0"]);
	assert.equal(saved(), undefined, "and one after the caret moved on does not");
});

test("the linked moves are drawn over the path, and a plunge seen end on is ringed", () => {
	const page = openPage(makeDocument(PASSES));
	const strokes = code => JSON.parse(page.run(`(() => {
		setLinkTarget(${code}, false);
		const state = viewStateByKey.get("primary");
		const scene = getVisibleProjectedData(getProjectedPlaneData(state.planeKey, planes[state.planeKey]), getVisibilityState());
		const strokes = makeLinkStrokes({ link: getSceneLink(scene), unitsPerPixel: 0.1, endpointSize: 0.4, lineScale: 1 });
		return JSON.stringify({ under: strokes.under.map(item => item.projectedPoints.length), over: strokes.over.map(item => item.projectedPoints.length) });
	})()`));
	assert.deepEqual(strokes("{ start: 4, end: 4, occurrences: {} }"), { under: [2, 2], over: [2, 2, 2] });
	assert.deepEqual(strokes("{ start: 3, end: 3, occurrences: {} }"), { under: [25], over: [25] }, "passes at one place share a ring");
});

test("the panel follows the caret and opens a clicked move at its occurrence", async () => {
	const posted = [];
	let receive;
	vscode.window.createWebviewPanel = () => ({ webview: { html: "", onDidReceiveMessage: handler => { receive = handler; }, postMessage: async message => posted.push(message) }, onDidDispose() {}, reveal() {} });
	await host.activate();
	const document = host.makeTextDocument(PASSES, "link.nc");
	const editor = await host.showEditor(document, 4);
	await vscode.commands.executeCommand("kaijuNC.vision");
	const last = () => posted.filter(message => message.type === "linkTarget").at(-1);
	await receive({ type: "visionReady" });
	assert.deepEqual(last(), { type: "linkTarget", stale: false, target: { start: 4, end: 4, occurrences: {} } });
	await host.showEditor(document, 5);
	assert.equal(last().target.start, 5);
	selectOccurrence(document, 5, 1);
	assert.deepEqual(last().target.occurrences, { 5: 1 }, "an occurrence chosen in Sense");

	vscode.window.showTextDocument = async () => editor;
	await receive({ type: "openVisionMove", lineNumber: 4, run: 2 });
	assert.equal(editor.selection.active.line, 4);
	assert.equal(getSelectedOccurrence(document, 4), 2);

	const shown = [];
	editor.revealRange = () => {};
	vscode.window.showTextDocument = async (shownDocument, column, preserveFocus) => { shown.push(preserveFocus); return editor; };
	await receive({ type: "changeVisionLines", uri: "", add: 5, run: 0 });
	assert.deepEqual(editor.selections.map(selection => selection.active.line), [5, 4]);
	assert.equal(getSelectedOccurrence(document, 5), 0);
	await receive({ type: "changeVisionLines", uri: "", remove: 4 });
	await receive({ type: "changeVisionLines", uri: "", remove: 5 });
	assert.deepEqual(editor.selections.map(selection => selection.active.line), [5], "the last cursor stays");
	assert.deepEqual(shown, [true, true, true], "typing doesn't go to the program");
	await receive({ type: "changeVisionLines", uri: "file:///elsewhere.nc", add: 1 });
	assert.equal(shown.length, 3, "only a file the program ran");
	vscode.window.showTextDocument = async () => editor;
	await receive({ type: "openVisionMove", lineNumber: 4, run: 2 });

	posted.length = 0;
	const other = host.makeTextDocument("G0 X1\nM30", "other.nc");
	await host.showEditor(other, 1);
	assert.equal(last().target.uri, other.uri.toString(), "another file only matches moves the program ran from it");

	document.version++;
	await host.fire("changeDocument", { document, contentChanges: [] });
	await host.showEditor(document, 5);
	assert.deepEqual(last(), { type: "linkTarget", stale: true, target: undefined });
	await receive({ type: "openVisionMove", lineNumber: 2, run: 0 });
	assert.equal(editor.selection.active.line, 4, "a report of an older version goes nowhere");
	for (const item of host.context.subscriptions) item?.dispose?.();
});
