// Trace: jumps after THEN and ELSE, calls and their files, settings that change while a
// panel has the focus, and what a stop says. Its own file: it activates the extension.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const { buildExecutionTrace, getDetailedExecutionTrace, getExecutionTrace, readProgramFlow, scheduleExecutionTrace } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildNMap } = require("../src/kaijuNMap/model");
const { makeTraceTooltip } = require("../src/kaijuTrace/statusBar");

const text = lines => Array.isArray(lines) ? lines.join("\n") : lines;
const run = (lines, options) => buildExecutionTrace(makeDocument(text(lines)), { includeDecompositionData: true, ...options });
// The lines that ran, from 1.
const ran = (lines, options) => run(lines, options).executionEntries.map(entry => entry.lineNumber + 1);
const mapOf = lines => {
	const document = makeDocument(text(lines));
	return buildNMap(document, buildExecutionTrace(document, { recordPath: true }));
};
const block = (map, name) => map.blocks.find(item => item.name === name);

async function withFolder(files, action) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-flow-"));
	for (const [name, source] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), source);
	const file = name => path.join(folder, name);
	const open = name => makeDocument(fs.readFileSync(file(name), "utf8"), { fsPath: file(name), fileName: file(name) });
	try {
		return await action({ file, open });
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

test.before(() => host.activate());
test.after(() => { for (const item of host.context.subscriptions) item?.dispose?.(); });

test("THEN and ELSE need no space before the word after them", () => {
	const program = (line, value) => [`#1=${value}`, line, "G0 X9.", "M30", "O2", "G0 X99.", "M99"];
	for (const line of ["IF[#1EQ2]THENG0X50.", "IF[#1EQ2]THENM98P2", "IF[#1EQ2]THENG0X3.ELSEG0X4."]) {
		const [spaced, compact] = [line.replace("THEN", " THEN ").replace("ELSE", " ELSE "), line].map(form => [1, 2].map(value => {
			const result = run(program(form, value));
			return [result.status, result.executionEntries.map(entry => [entry.lineNumber, entry.effectiveCodeLine.replace(/\s/g, "")])];
		}));
		assert.deepEqual(compact, spaced, line);
	}
	assert.deepEqual(ran(program("IF[#1EQ2]THENM98P2", 1)), [1, 2, 3, 4]);
	assert.deepEqual(ran(program("IF[#1EQ2]THENM98P2", 2)), [1, 2, 5, 6, 7, 3, 4]);
	const branches = ["#1=1", "IF[#1EQ2]THEN", "G0X1.", "ELSEG0X2.", "ENDIF", "M30"];
	assert.equal(run(branches).executionEntries.find(entry => entry.lineNumber === 3).effectiveCodeLine, "G0X2.");
});

test("a GOTO after THEN or ELSE jumps, and N Map, Alert's targets and Decomposition know it", async () => {
	const after = line => ["#1=1", "G0 X0", line, "G0 X50.", "N20 G0 X60.", "M30"];
	for (const line of ["IF[#1 EQ 1]THEN GOTO 20", "IF[#1 EQ 1]THENGOTO20", "IF[#1 EQ 2] THEN #2=1 ELSE GOTO 20", "IF[#1 EQ 1] THEN GOTO [#1*20]"]) {
		assert.deepEqual(ran(after(line)), [1, 2, 3, 5, 6], line);
	}
	assert.deepEqual(ran(after("IF[#1 EQ 2]THEN GOTO 20")), [1, 2, 3, 4, 5, 6]);
	const block = ["#1=1", "IF[#1 EQ 2]THEN", "G0 X1.", "ELSE GOTO 20", "G0 X2.", "ENDIF", "N20 M30"];
	assert.deepEqual(ran(block), [1, 2, 4, 7]);
	assert.equal(run(after("IF[#1 EQ 1]THEN GOTO 99")).stop.message, "Could not find target N99.");

	const gotos = lines => readProgramFlow(makeDocument(text(lines))).gotos.map(({ lineNumber, target, condition, targetLine }) => [lineNumber + 1, target, condition, targetLine]);
	assert.deepEqual(gotos(after("IF[#1 EQ 1] THEN GOTO 20 ELSE GOTO 30")), [[3, "20", "[#1 EQ 1]", 4], [3, "30", "NOT [#1 EQ 1]", undefined]]);
	assert.deepEqual(gotos(block), [[4, "20", "NOT [#1 EQ 2]", 6]]);
	const rows = mapOf(["#1=1", "N10 IF[#1 EQ 1] THEN GOTO 20 ELSE GOTO 30", "N20 G0 X1.", "#1=#1+1", "IF[#1 LT 3] GOTO 10", "N30 M30"]).blocks.flatMap(item => item.rows);
	assert.deepEqual(rows.map(row => [row.target, row.condition, row.count]), [["N20", "#1 EQ 1", 1], ["N30", "NOT [#1 EQ 1]", 1], ["N10", "#1 LT 3", 1]]);
	const { text: output } = await decomposeDocument(makeDocument(text(after("IF[#1 EQ 1]THEN GOTO 20"))));
	assert.match(output, /GOTO 20/);
	assert.doesNotMatch(output, /X50/);
});

test("a macro copied from one that was never set still matches #0 and 0", () => {
	for (const copy of ["#101=#20", "#101=[#20]", "#102=#20\n#101=#102"]) {
		for (const value of ["#0", "0"]) assert.equal(run(`${copy}\nIF[#101 EQ ${value}] GOTO 9\nG0 X99.\nN9 M30`).executionEntries.some(entry => entry.sourceLine === "G0 X99."), false, `${copy} and ${value}`);
	}
	// Worked out, or set again, it is a number.
	for (const copy of ["#101=#20+0", "#101=#20\n#101=0"]) assert.equal(run(`${copy}\nIF[#101 EQ #0] GOTO 9\nG0 X99.\nN9 M30`).executionEntries.some(entry => entry.sourceLine === "G0 X99."), true, copy);
	// The same line with the same values, but #1 is no longer one that may be empty.
	assert.deepEqual(ran("GOTO 1\nN1 #3=#1\nIF[#1 EQ #0] GOTO 2\nM30\nN2 #1=0\n#3=0\nGOTO 1"), [1, 2, 3, 5, 6, 7, 2, 3, 4]);
});

test("a sequence or program number that is whole but for rounding is found", () => {
	assert.deepEqual(ran("#1=1.1\nGOTO[#1*100]\nG0 X1.\nN110 M30"), [1, 2, 4]);
	assert.deepEqual(ran("#1=1.001\nM98 P[#1*1000]\nM30\nO1001\nM99"), [1, 2, 4, 5, 3]);
	assert.equal(run("#1=1.105\nGOTO[#1*100]\nN110 M30").status, "error");
	configurationValues.set("kaijuNC.trace.comparisonTolerance", 1);
	try {
		assert.equal(run("#1=1.105\nGOTO[#1*100]\nN110 M30").status, "error", "the comparison tolerance has no say in it");
	} finally {
		configurationValues.delete("kaijuNC.trace.comparisonTolerance");
	}
});

test("every trace uses the comparison tolerance of the settings", async () => {
	const source = "#1=5.005\nIF[#1 EQ 5]GOTO 20\nG0 X1.\nN20 M30";
	const document = host.makeTextDocument(source, "tolerance.nc");
	assert.equal(getDetailedExecutionTrace(document).steps, 4);
	configurationValues.set("kaijuNC.trace.comparisonTolerance", 0.01);
	try {
		await host.showEditor(document, 0);
		scheduleExecutionTrace(document, { force: true });
		await host.waitFor(() => getExecutionTrace(document)?.status === "ready", "the trace ends");
		assert.deepEqual([getExecutionTrace(document), getDetailedExecutionTrace(document), buildExecutionTrace(document)].map(trace => trace.steps), [3, 3, 3]);
		assert.equal(buildExecutionTrace(document, { comparisonTolerance: 0 }).steps, 4);
	} finally {
		configurationValues.delete("kaijuNC.trace.comparisonTolerance");
	}
});

test("a program that isn't found is looked for once in a run", () => withFolder({ "MAIN.NC": `O1\n${"G65 P9810 X1.\n".repeat(200)}M30`, "OTHER.NC": "O5\nM99" }, ({ open }) => {
	const { readdirSync } = fs;
	let reads = 0;
	fs.readdirSync = (...args) => { reads++; return readdirSync(...args); };
	try {
		const trace = buildExecutionTrace(open("MAIN.NC"));
		assert.equal(trace.problems.length, 200);
		assert.ok(reads <= 3, `${reads} reads of the folder`);
	} finally {
		fs.readdirSync = readdirSync;
	}
}));

test("an O number typed into a file is found once it is saved", () => withFolder({ "MAIN.NC": "O1\nM98 P1000\nM30", "POCKET.NC": "" }, ({ file, open }) => {
	const main = open("MAIN.NC");
	// Saving into a file leaves its folder's own time as it was.
	const keepTime = () => fs.utimesSync(path.dirname(file("MAIN.NC")), 1e9, 1e9);
	keepTime();
	assert.equal(buildExecutionTrace(main).status, "error");
	fs.writeFileSync(file("POCKET.NC"), "O1000\nG0 X5.\nM99");
	keepTime();
	assert.equal(buildExecutionTrace(main).status, "error", "a file changed elsewhere isn't read again");
	return host.fire("saveDocument", open("POCKET.NC")).then(() => assert.equal(buildExecutionTrace(main).status, "ready"));
}));

test("a setting that changes while a panel has the focus still gives a new trace", async () => {
	const document = host.makeTextDocument("G0 X1.\n/G0 X2.\nM30", "unfocused.nc");
	await host.showEditor(document, 0);
	await host.waitFor(() => getExecutionTrace(document)?.status === "ready", "the first trace");
	const editor = vscode.window.activeTextEditor;
	vscode.window.activeTextEditor = undefined;
	configurationValues.set("kaijuNC.machineProfiles.blockDelete", true);
	try {
		await host.fire("configuration", { affectsConfiguration: key => key === "kaijuNC.machineProfiles.blockDelete" });
		await host.waitFor(() => getExecutionTrace(document)?.status === "ready", "the new trace");
		assert.equal(getExecutionTrace(document).blockDelete, true);
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.blockDelete");
		vscode.window.activeTextEditor = editor;
	}
});

test("N Map asks for a trace when a setting dropped the one it had, also when the program isn't on screen", async () => {
	const posted = [];
	const createWebviewPanel = vscode.window.createWebviewPanel;
	let receive;
	vscode.window.createWebviewPanel = () => ({
		visible: true,
		webview: { html: "", onDidReceiveMessage: handler => { receive = handler; }, postMessage: async message => { posted.push(message.type); return true; } },
		onDidDispose() {}, onDidChangeViewState() {}, reveal() {}, dispose() {}
	});
	const { activeTextEditor, visibleTextEditors } = vscode.window;
	try {
		const document = host.makeTextDocument("G0 X1.\n/G0 X2.\nM30", "covered.nc");
		await host.showEditor(document, 0);
		await vscode.commands.executeCommand("kaijuNC.nMap");
		await receive({ type: "ready" });
		await host.waitFor(() => posted.includes("map") && getExecutionTrace(document)?.status === "ready", "the first map");
		posted.length = 0;
		Object.assign(vscode.window, { activeTextEditor: undefined, visibleTextEditors: [] });
		configurationValues.set("kaijuNC.machineProfiles.blockDelete", true);
		await host.fire("configuration", { affectsConfiguration: key => key === "kaijuNC.machineProfiles.blockDelete" });
		await host.waitFor(() => posted.includes("map"), "the new map");
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.blockDelete");
		Object.assign(vscode.window, { activeTextEditor, visibleTextEditors, createWebviewPanel });
	}
});

test("editing an alarm's message shows the new one", async () => {
	const source = "#1=1\nIF[#1 EQ 1]GOTO 90\nM30\nN90 #3000=1(OLD MESSAGE)";
	const document = host.makeTextDocument(source, "alarm.nc");
	await host.showEditor(document, 0);
	await host.waitFor(() => getExecutionTrace(document)?.status === "terminal", "the alarm");
	const next = host.makeTextDocument(source.replace("OLD", "NEW"), "next.nc");
	for (const key of ["lineCount", "lineAt", "getText", "positionAt", "offsetAt"]) document[key] = next[key];
	document.version++;
	await host.fire("changeDocument", { document, contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), text: "" }] });
	await host.waitFor(() => getExecutionTrace(document)?.status === "terminal", "the alarm again");
	assert.match(getExecutionTrace(document).stop.message, /NEW MESSAGE/);
});

test("an alarm in another file names its line, and a division by zero is listed once", () => withFolder({
	"MAIN.NC": "O1\nG0 X5.\nM98 P1000\nM30", "O1000.NC": "O1000\nG0 X1.\n#3000=2(SUB ALARM)\nM99",
	"DIVIDE.NC": "O2\nM98 P2000\nM30", "O2000.NC": "O2000\n#1=0\n#2=5/#1\nM99"
}, ({ open }) => {
	assert.equal(buildExecutionTrace(open("MAIN.NC")).stop.message, 'O1000.NC, line 3: #3000 alarm "SUB ALARM": the control would alarm and stop here.');
	const divided = buildExecutionTrace(open("DIVIDE.NC"));
	assert.equal(divided.stop.message, "O2000.NC, line 3: Division by zero in 5/#1: the control would alarm and stop here.");
	for (const trace of [divided, run("#1=0\n#2=5/#1\nM30")]) assert.equal(makeTraceTooltip(trace).split("Division by zero").length, 2);
}));

test("a stop's path is the main program's own way, and none inside a call", () => {
	const inCall = ["#1=1", "M98 P2", "G0 X1.", "#3000=1(CHECK)", "M30", "O2", "IF[#1 EQ 1]GOTO 5", "G0 X3.", "N5 M99"];
	assert.match(makeTraceTooltip(run(inCall)), /\nPath: L1 ↓ L4 ✕$/);
	assert.doesNotMatch(makeTraceTooltip(run(["M98 P2", "M30", "O2", "GOTO 5", "N5 #3000=1"])), /Path/);
	assert.match(makeTraceTooltip(run(["M98 P2", "G0 X1.", "N7 G0 X2.", "#3000=1", "M30", "O2", "M99 P7"])), /\nPath: L1 → L3 ↓ L4 ✕$/, "M99 P goes on at N7");
	assert.match(makeTraceTooltip(run(["M98 P2", "M30", "O2", "N1 G0 X1.", "GOTO 1"])), /Loop: L4 ↓ L5 → L4 ↻/, "a loop in a call is still shown");
});

test("N Map's flow arrows count only what ran on into the block", () => {
	const returned = mapOf(["O1", "N10 M98 P2", "N20 G0 X0", "N30 G0 X1.", "M30", "O2", "G0 X5.", "M99 P30"]);
	assert.deepEqual([block(returned, "N20").runs, block(returned, "N20").next.count, block(returned, "N30").runs], [0, 0, 1]);
	const loop = last => mapOf(["O1", "G0 X0.", "#1=0", "N10 G0 X1.", "#1=#1+1", last, "N20 M30"]);
	assert.equal(block(loop("IF[#1 LT 3] GOTO 10"), "Start").next.count, 1);
	assert.equal(block(mapOf(["O1", "G0 X0.", "N10 G0 X1.", "GOTO 10", "N20 M30"]), "Start").next.count, 1, "an endless loop");
	assert.equal(block(mapOf(["O1", "G0 X0.", "#1=0", "N10 WHILE[#1 LT 3] DO1", "G0 X1.", "END1", "N20 M30"]), "Start").next.count, 1, "a WHILE that can never end");
});

test("the status bar's tip comes last, after the problems", () => {
	const tooltip = makeTraceTooltip(run("#1=5\nIF[BIN[#1] EQ 5]GOTO 20\nG0 X#100\n#101=#100\nN20 M30"));
	assert.match(tooltip, /Trace problems:\nLine 2: [^\n]+\n\nTip: To set an assumed default[^\n]+$/);
});

test("leaving a WHILE with a GOTO on every pass keeps Trace's work per step the same", () => {
	const source = passes => `#1=0\nWHILE[#1 LT ${passes}] DO1\n#2=0\nWHILE[#2 LT 9] DO2\n#2=#2+1\nIF[#2 GE 2] GOTO 50\nEND2\nN50 #1=#1+1\nEND1\nM30`;
	const time = passes => { const start = performance.now(); assert.equal(run(source(passes), { includeDecompositionData: false }).status, "ready"); return performance.now() - start; };
	time(500);
	const [few, many] = [time(2500), time(20000)];
	assert.ok(many < few * 30 + 200, `${Math.round(few)} ms for 2,500 passes, ${Math.round(many)} ms for 20,000`);
});

test("a loop that waits for the control's clock runs once, goes on, and leaves the time incomplete", () => {
	const { analyzeChronobladeRange } = require("../src/MetaMotionEngine");
	const run = source => {
		const document = makeDocument(source), result = buildExecutionTrace(document, { includeExecutionEntries: true });
		return { status: result.status, stop: result.stopReason, kinds: result.problems.map(problem => problem.kind), messages: result.problems.map(problem => problem.message),
			lines: result.executionEntries.map(entry => entry.lineNumber + 1), document, result };
	};
	const warmUp = "G90 G0 X0 Y0\n#3001=0\nWHILE[#3001 LT 5000]DO1\nG1 X10. F200.\nG1 X0.\nEND1\nG0 X100.\nM30";
	const loop = run(warmUp);
	assert.deepEqual([loop.stop, loop.kinds, loop.lines], ["complete", ["clockWait"], [1, 2, 3, 4, 5, 6, 3, 7, 8]]);
	assert.match(loop.messages[0], /waits for the control's clock, #3001\. KAIJU runs it once and goes on/);
	const { rows, summary } = analyzeChronobladeRange(loop.document, undefined, { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 6000, executionTrace: loop.result });
	assert.deepEqual(rows.filter(row => !Number.isFinite(row.timeSeconds)).map(row => [row.lineNumber, row.instruction]), [[3, "Wait for #3001"]]);
	assert.equal(summary.unknownTimeRows, 1);

	const back = run("G90 G0 X0 Y0\n#3001=0\nN10 G1 X10. F200.\nX0.\nIF[#3001 LT 60000]GOTO 10\nG0 X100.\nM30");
	assert.deepEqual([back.stop, back.kinds, back.lines], ["complete", ["clockWait"], [1, 2, 3, 4, 5, 6, 7]]);
	const twice = run("#1=0\nWHILE[#1 LT 2]DO2\n#3001=0\nWHILE[#3001 LT 5000]DO1\nG4 P100\nEND1\n#1=#1+1\nEND2\nM30");
	assert.deepEqual([twice.stop, twice.lines.filter(line => line === 5).length], ["complete", 2], "each time it is reached");
	assert.deepEqual(run("WHILE[[#1001 EQ 0] AND [#3001 LT 500]]DO1\nEND1\nM30").kinds, ["clockWait"], "with an input beside it");
});

test("a counting loop with a clock as a time limit still counts, and other endless loops still stop", () => {
	const run = source => buildExecutionTrace(makeDocument(source), { includeExecutionEntries: true });
	const counted = run("#1=0\n#3001=0\nWHILE[[#1 LT 4] AND [#3001 LT 60000]]DO1\nG1 X#1 F100.\n#1=#1+1\nEND1\nM30");
	assert.deepEqual([counted.stopReason, counted.problems, counted.executionEntries.filter(entry => entry.lineNumber === 3).length], ["complete", [], 4]);
	const limit = run("#1=0\n#3001=0\nN10 G1 X#1 F100.\n#1=#1+1\nIF[#3001 GT 60000]GOTO 99\nIF[#1 LT 3]GOTO 10\nN99 M30");
	assert.deepEqual([limit.stopReason, limit.problems, limit.executionEntries.filter(entry => entry.lineNumber === 2).length], ["complete", [], 3]);
	assert.equal(run("#1=0\nWHILE[#1 LT 5]DO1\nG4 P1\nEND1\nM30").stopReason, "repeating");
	assert.equal(run("WHILE[#3001 LT 5000]DO1\n#3001=0\nEND1\nM30").stopReason, "repeating", "it sets the clock back each pass");
});
