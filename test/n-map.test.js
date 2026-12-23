const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { buildNMap, formatCondition } = require("../src/kaijuNMap/model");
const { renderNMapHtml } = require("../src/kaijuNMap/page");

function mapOf(source, options = {}) {
	const document = makeDocument(source);
	const trace = buildExecutionTrace(document, { recordPath: true, ...options });
	return buildNMap(document, trace);
}
const byName = map => Object.fromEntries(map.blocks.map(block => [block.name, block]));
const edgeNames = (map, row) => row.edges.map(edge => [map.blocks.find(block => block.id === edge.to).name, edge.count]);

const PARTS = `%
O1 (PARTS)
#500=2
#100=0
N10 (CHECK)
IF[#500GT3]GOTO900
N20
GOTO[#500*100]
N100 (PART 1)
T1 M6
GOTO400
N200 (PART 2)
T2 M6 (ROUGHER)
#101=0
N210
#101=#101+1
IF[#101 LT 4] GOTO210
N220
GOTO400
N300
IF[#101EQ9]GOTO350
N400 (DRILL)
#100=#100+1
IF[#100LT3]GOTO20
GOTO990
N900
#3000=1(BAD PART)
N990 M30`;

test("the N map counts blocks, jumps and where computed jumps went", () => {
	const map = mapOf(PARTS);
	const blocks = byName(map);
	assert.deepEqual(map.blocks.map(block => [block.name, block.runs]), [
		["Start", 1], ["N10", 1], ["N20", 3], ["N100", 0], ["N200", 3], ["N210", 12], ["N220", 3], ["N300", 0], ["N400", 3], ["N900", 0], ["N990", 1]
	]);
	assert.deepEqual(blocks.N10.rows.map(row => [row.target, row.condition, row.count, edgeNames(map, row)]), [["N900", "#500 GT 3", 0, [["N900", 0]]]]);
	assert.deepEqual([blocks.N20.rows[0].computed, blocks.N20.rows[0].names, edgeNames(map, blocks.N20.rows[0])], ["[#500*100]", ["N200"], [["N200", 3]]]);
	assert.deepEqual([blocks.N210.rows[0].count, edgeNames(map, blocks.N210.rows[0])], [9, [["N210", 9]]]);
	assert.deepEqual(blocks.N210.perEntry, { entries: 3, each: 4 });
	assert.equal(blocks.N20.perEntry, undefined, "entered once from outside its loop");
	assert.deepEqual([blocks.N300.rows[0].missing, blocks.N300.rows[0].edges], [true, []]);
	assert.deepEqual(map.blocks.filter(block => block.next && block.next.count).map(block => [block.name, block.next.count]), [["Start", 1], ["N10", 1], ["N200", 3], ["N210", 3]]);
	assert.deepEqual([blocks.N200.tools, blocks.N900.ends, blocks.N990.ends], [["T2 ROUGHER"], ["alarm"], ["programEnd"]]);
	assert.equal(blocks.N210.color, blocks.N200.color, "a block keeps the tool before it");
	assert.equal(map.cutShort, undefined);
});

test("WHILE loops show their passes, with arrows only across blocks", () => {
	const inside = mapOf("N10\nWHILE[#1LT5]DO1\n#1=#1+1\nEND1\nN20\nM30");
	assert.deepEqual(byName(inside).N10.rows.map(row => [row.kind, row.condition, row.count, row.edges]), [["while", "#1 LT 5", 5, []]]);
	assert.deepEqual([byName(inside).N10.next.count, byName(inside).N20.runs], [1, 1]);
	assert.deepEqual(inside.assumed, ["#1"]);
	const onLabel = byName(mapOf("N10 WHILE[#1LT5]DO1\n#1=#1+1\nEND1\nN20\nM30"));
	assert.deepEqual([onLabel.N10.runs, onLabel.N10.rows[0].count, onLabel.N20.runs, onLabel.N10.next.count], [1, 5, 1, 1]);
	const across = mapOf("#1=0\nN10\nWHILE[#1LT5]DO1\nN20\n#1=#1+1\nN30\nEND1\nN40\nM30");
	const blocks = byName(across);
	assert.deepEqual(blocks.N30.rows.map(row => [row.kind, row.text, edgeNames(across, row)]), [["end", "END1", [["N10", 5]]]]);
	assert.deepEqual(edgeNames(across, blocks.N10.rows[0]), [["N40", 1]]);
	assert.deepEqual([blocks.N10.next.count, blocks.N20.next.count, blocks.N30.next.count], [5, 5, 0]);
});

test("a run cut short shows minimums and 'not reached', and large loops keep their count", () => {
	const loop = limit => `N1\n#1=0\nN10\n#1=#1+1\nIF[#1LT${limit}]GOTO10\nN20\nM30`;
	assert.deepEqual(mapOf(loop(100)).blocks.map(block => [block.name, block.runs, Boolean(block.open)]), [["N1", 1, false], ["N10", 100, false], ["N20", 1, false]]);
	assert.equal(byName(mapOf(loop(100))).N10.rows[0].count, 99);
	const cut = mapOf(loop(100000), { maxExecutionSteps: 3000 });
	assert.match(cut.cutShort.message, /3000 execution steps/);
	const blocks = byName(cut);
	assert.deepEqual([blocks.N1.open, blocks.N10.open, blocks.N10.rows[0].open, blocks.N20.runs], [false, true, true, 0]);
	assert.ok(blocks.N10.runs > 900);
	const missing = mapOf("N10\nGOTO[50+5]\nN20\nM30");
	assert.match(missing.cutShort.message, /N55/);
	assert.equal(missing.cutShort.line, 1);
	assert.equal(mapOf("N10\n#3000=1(STOP)\nN20\nM30").cutShort, undefined, "an alarm is the program's own end");
});

test("a stopped loop highlights only the outer loop's blocks, rows and arrows", () => {
	const source = [
		"#1 = 3",
		"N10 (INNER)",
		"#1 = #1 - 1",
		"IF[#1 LE 0] GOTO 20",
		"GOTO 10",
		"N20 (MIDDLE)",
		"G0 X1.",
		"N30 (OUTER)",
		"#1 = 3",
		"GOTO 10",
		"N40 M30"
	].join("\n");
	const map = mapOf(source);
	const blocks = byName(map);
	assert.deepEqual(map.cutShort.loop, {
		top: 1,
		back: 9,
		blocks: [
			{ id: 1, name: "N10", line: 1 },
			{ id: 5, name: "N20", line: 5 },
			{ id: 7, name: "N30", line: 7 }
		]
	});
	assert.deepEqual([Boolean(blocks.Start.inStopLoop), Boolean(blocks.N10.inStopLoop), Boolean(blocks.N20.inStopLoop), Boolean(blocks.N30.inStopLoop), Boolean(blocks.N40.inStopLoop)], [false, true, true, true, false]);
	assert.equal(blocks.N20.next.inStopLoop, true);
	assert.equal(blocks.N10.rows[0].inStopLoop, true, "exit jump into N20 is part of the outer loop");
	assert.equal(blocks.N10.rows[0].edges[0].inStopLoop, true);
	assert.equal(blocks.N10.rows[1].inStopLoop, undefined, "inner self-loop is not highlighted");
	assert.equal(blocks.N30.rows[0].inStopLoop, true, "outer back-jump into N10 is highlighted");
	assert.equal(blocks.N30.rows[0].edges[0].inStopLoop, true);
});

test("before Trace finishes, the map shows the program as written", () => {
	const map = buildNMap(makeDocument(PARTS), undefined);
	assert.equal(map.traced, false);
	assert.deepEqual(byName(map).N210.rows[0].edges.map(edge => edge.count), [0]);
	assert.equal(byName(map).N210.runs, undefined);
	assert.deepEqual(buildNMap(makeDocument("%\nO1\nN10\nM30"), undefined).blocks.map(block => block.name), ["N10"], "no Start for a program number alone");
	assert.deepEqual(mapOf("G0 X0\nM30").blocks, [], "no N codes, nothing to map");
	assert.deepEqual(mapOf("").blocks, []);
});

test("conditions are spaced for reading", () => {
	assert.equal(formatCondition("[#1LT3]"), "#1 LT 3");
	assert.equal(formatCondition("[#1LTABS[#2]]"), "#1 LT ABS[#2]");
	assert.equal(formatCondition("[[#1 EQ 0] OR [#2GE#3]]"), "[#1 EQ 0] OR [#2 GE #3]");
	assert.equal(formatCondition("[#DEPTH LT -2.5]"), "#DEPTH LT -2.5");
	assert.equal(formatCondition(undefined), "");
});

test("the panel follows its program's Trace, and only goes to lines of the map it shows", async () => {
	host.activate();
	const posted = [];
	let receive, viewStateChanged;
	const panel = {
		visible: true,
		webview: { html: "", postMessage: message => posted.push(message), onDidReceiveMessage: handler => { receive = handler; } },
		reveal() {}, onDidDispose() {}, onDidChangeViewState(handler) { viewStateChanged = handler; }, dispose() {}
	};
	vscode.window.createWebviewPanel = () => panel;
	const open = () => host.registered.commands.get("kaijuNC.nMap")();
	vscode.window.activeTextEditor = undefined;
	open();
	assert.match(host.messages.at(-1).message, /Open a G-code document/);
	const document = host.makeTextDocument(PARTS, "parts.nc");
	const editor = await host.showEditor(document, 14);
	open();
	new Function(/<script[^>]*>([\s\S]*?)<\/script>/.exec(panel.webview.html)[1]);
	assert.deepEqual(posted, [], "nothing is sent before the page is ready");
	await receive({ type: "ready" });
	await host.waitFor(() => posted.some(message => message.type === "map" && message.map.traced), "a traced map");
	assert.equal(posted.findLast(message => message.type === "map").file, "parts.nc");
	assert.deepEqual(posted.filter(message => message.type === "caret").at(-1), { type: "caret", line: 14 });
	// Pressing a block gives the panel the focus: a redraw would take the block away
	// before the click is over.
	const maps = () => posted.filter(message => message.type === "map").length;
	const sent = maps();
	viewStateChanged();
	assert.equal(maps(), sent, "the map that is up isn't sent again");
	panel.visible = false;
	document.version += 1;
	await host.fire("changeDocument", { document, contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), text: "" }] });
	await new Promise(resolve => setTimeout(resolve, 600));
	assert.equal(maps(), sent, "a hidden panel waits");
	panel.visible = true;
	viewStateChanged();
	await host.waitFor(() => maps() === sent + 1, "the new map once it's visible");
	await receive({ type: "ready" });
	assert.equal(maps(), sent + 2, "a page that starts again gets its map");
	let shown;
	vscode.window.showTextDocument = async target => { shown = target; return editor; };
	await receive({ type: "go", line: 5, version: document.version + 1 });
	await receive({ type: "go", line: 5000, version: document.version });
	assert.equal(shown, undefined);
	await receive({ type: "go", line: 5, version: document.version });
	assert.equal(shown, document);
	assert.equal(editor.selection.active.line, 5);
	posted.length = 0;
	const other = host.makeTextDocument("N1\nM30", "other.nc");
	await host.showEditor(other, 1);
	await new Promise(resolve => setTimeout(resolve, 600));
	assert.deepEqual(posted.filter(message => message.type !== "map" || message.file !== "parts.nc"), [], "another program doesn't reach the map");
	await host.fire("closeDocument", document);
	assert.ok(posted.some(message => message.type === "closed"));
});

test("the page escapes program text", () => {
	const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(renderNMapHtml())[1];
	assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML/);
});
