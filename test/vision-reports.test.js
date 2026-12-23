// What a Vision report keeps over refreshes, playback and other programs, and when it
// no longer matches its program. Its own file: the Vision panel is module state.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { configurationValues, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const trace = require("../src/MetaExecutionTrace");
const machine = require("../src/MetaMachineMode");
const { analyzeChronobladeRange } = require("../src/MetaMotionEngine");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { runVision } = require("./example-webview-harness");

const PROGRAM = "G21 G90 G17\nG0 X0 Y0 Z5.\nG1 X10. F100.\nG1 Y20.\nM30";
const layouts = [];
let layout, panel;
vscode.window.createWebviewPanel = () => {
	const closed = [];
	let html = "";
	panel = {
		renders: 0, posted: [],
		webview: {
			get html() { return html; },
			set html(value) { html = value; panel.renders++; },
			onDidReceiveMessage(handler) { panel.receive = handler; },
			postMessage: async message => { panel.posted.push(message); return true; }
		},
		onDidDispose: handler => closed.push(handler),
		reveal() {},
		close: () => closed.forEach(handler => handler())
	};
	return panel;
};

const data = () => JSON.parse(/id="vision-data"[^>]*>([\s\S]*?)<\/script>/.exec(panel.webview.html)[1]);
const lastX = () => data().rows.filter(row => row.type === "motion").at(-1).end.x;
const link = () => panel.posted.filter(message => message.type === "linkTarget").at(-1);
// The page sends its own options along with every change.
const change = (type, changes = {}, extra = {}) => panel.receive({ type, options: { ...data().options, ...changes }, ...extra });
const visionCommand = () => vscode.commands.executeCommand("kaijuNC.vision");

async function traced(document) {
	trace.scheduleExecutionTrace(document);
	await host.waitFor(() => trace.getExecutionTrace(document)?.status !== "running", "the trace ends");
	await new Promise(resolve => setTimeout(resolve, 20));
	return document;
}

async function open(source, name, line = 0) {
	const document = host.makeTextDocument(source, name);
	await host.showEditor(document, line);
	await visionCommand();
	return traced(document);
}

async function edit(document, source, contentChanges = [{ range: new vscode.Range(0, 0, 0, 0), text: "" }]) {
	const next = host.makeTextDocument(source, "next.nc");
	for (const key of ["lineCount", "lineAt", "getText", "positionAt", "offsetAt"]) document[key] = next[key];
	document.version++;
	await host.fire("changeDocument", { document, contentChanges });
}

test.before(async () => {
	await host.activate();
	const run = vscode.commands.executeCommand;
	vscode.commands.executeCommand = async (id, ...args) => {
		if (id === "vscode.getEditorLayout") return layout;
		if (id === "vscode.setEditorLayout") return void layouts.push(args[0]);
		return run(id, ...args);
	};
	vscode.workspace.openTextDocument = async uri => vscode.workspace.textDocuments.find(document => document.uri.toString() === uri.toString());
});
test.after(() => { for (const item of host.context.subscriptions) item?.dispose?.(); });

test("the editor split is set when the report opens, not on a refresh", async () => {
	layout = { orientation: 0, groups: [{ size: 0.5 }, { size: 0.5 }] };
	const document = await open(PROGRAM, "split.nc");
	await change("setVisionLive", { live: true });
	const renders = panel.renders;
	await edit(document, PROGRAM.replace("X10.", "X12."));
	await traced(document);
	assert.deepEqual([panel.renders > renders, layouts.length], [true, 1]);
	layout = undefined;
	panel.close();
});

test("unticking the override box goes back to the program's own value, also after reopening", async () => {
	await open("#1=10.\nG21 G90 G17\nG0 X0 Y0\nG1 X#1 F100.\nM30", "override.nc");
	await change("saveMacroInputs", { overrideProgramInitialValues: true }, { macroInputs: { "#1": 55 }, overrideProgramInitialValues: true });
	assert.equal(lastX(), 55);
	await change("saveVisionSettings", { overrideProgramInitialValues: false });
	assert.equal(lastX(), 10);
	panel.close();
	await visionCommand();
	assert.equal(lastX(), 10);
	const renders = panel.renders;
	await change("saveVisionSettings", { showLabels: false });
	assert.equal(panel.renders, renders, "an option that doesn't change the path draws nothing again");
});

test("a header default in any form counts as the program's own value", async () => {
	await open("(#100 = DEPTH {5.})\n(#101 = WIDTH [@8.])\n(#102 {4.})\n(#103 = COPY [@#100])\nG0 X#100 Y#101 Z#102\nG1 X#103 Y#104 F100.\nM30", "defaults.nc");
	assert.deepEqual(data().macroVariables.map(({ macro, initialized }) => [macro, initialized]),
		[["#100", true], ["#101", true], ["#102", true], ["#103", true], ["#104", false]]);
});

test("changing a display option during playback keeps the playback through the next edit", async () => {
	const document = await open(PROGRAM, "lock.nc");
	await change("setVisionLive", { live: true });
	await panel.receive({ type: "startVisionPlayback" });
	assert.ok(data().playback, "playing");
	await change("saveVisionSettings", { showEndpoints: false });
	const renders = panel.renders;
	await edit(document, PROGRAM.replace("X10.", "X12."));
	await traced(document);
	assert.equal(panel.renders, renders);
	await change("stopVisionPlayback");
	assert.ok(!data().playback);
});

test("Play and Stop leave Motion data as it was", async () => {
	await open(PROGRAM, "written.nc");
	await change("setVisionAnalysis", { analysisMode: "asWritten" });
	assert.equal(data().options.analysisMode, "asWritten");
	await panel.receive({ type: "startVisionPlayback" });
	assert.equal(data().options.analysisMode, "trace", "playback runs on the trace");
	await change("stopVisionPlayback");
	assert.equal(data().options.analysisMode, "asWritten");
});

test("Play without a usable trace leaves Live on", async () => {
	const broken = "G21 G90 G17\nG0 X0 Y0\nGOTO 500\nM30";
	const document = await open(broken, "live.nc");
	await change("setVisionLive", { live: true });
	await panel.receive({ type: "startVisionPlayback" });
	assert.ok(!data().playback);
	const renders = panel.renders;
	await edit(document, "G21 G90 G17\nG0 X0 Y0\nG1 X7. F100.\nM30");
	await traced(document);
	assert.deepEqual([panel.renders > renders, lastX()], [true, 7]);
});

test("a report says where the trace stopped, why, and what was assumed", async () => {
	const source = "G21 G90 G17\nG0 X0 Y0\n#150=#138\nIF[#150GT9.]GOTO50\n#3000=101(<BORE> \"OUT\" OF TOL)\nN50 G1 X5. F100.\nM30";
	const title = () => /class="trace-warning" title="([^"]*)"/.exec(panel.webview.html)[1];
	const document = await open(source, "alarm.nc");
	const expected = /Trace stopped at line 5: [^"<>]*&lt;BORE&gt; &quot;OUT&quot; OF TOL/;
	assert.match(title(), expected);
	assert.match(title(), /Assumed zero: #138\.[\s\S]*Vision is showing as-written motion\./);
	assert.doesNotMatch(title(), /terminal/);

	await change("setVisionAnalysis", { analysisMode: "trace" });
	await change("setVisionLive", { live: true });
	await edit(document, "G21 G90 G17\nG0 X0 Y0\nG1 X5. F100.\nM30");
	await traced(document);
	await edit(document, "G21 G90 G17\nG0 X0 Y0\nGOTO500\nM30");
	await traced(document);
	const warning = panel.posted.filter(message => message.type === "liveTraceWarning").at(-1).warning;
	assert.match(warning, /Trace stopped at line 3: /);
	assert.equal(warning.match(/line 3/gi).length, 1, "said once");

	await open(source, "alarm-time.nc");
	const visionPanel = panel;
	try {
		await vscode.commands.executeCommand("kaijuNC.chronoblade");
		assert.notEqual(panel, visionPanel);
		assert.match(title(), expected);
		assert.match(title(), /Chronoblade is showing as-written timing\./);
		panel.close();
	} finally {
		panel = visionPanel;
	}
});

test("only Apply saves an assumed start", async () => {
	await open(PROGRAM, "start.nc");
	const saved = data().options.initialPosition;
	const preview = { coordinateSystem: "G53", x: 250, y: 0, z: 100 };
	await change("saveVisionSettings", { initialPosition: preview, showLabels: false });
	panel.close();
	await visionCommand();
	assert.deepEqual([data().options.initialPosition, data().options.showLabels], [saved, false]);
	await change("saveOffsets", { initialPosition: preview }, { offsets: {} });
	panel.close();
	await visionCommand();
	assert.equal(data().options.initialPosition.x, 250);
});

test("a machine change leaves the saved view plane of other programs alone", async () => {
	const first = await open(`${PROGRAM}\nG43 H1`, "plane1.nc");
	await change("saveVisionSettings", { plane: "iso" });
	const empty = host.makeTextDocument("", "plane-empty.nc");
	await host.showEditor(empty);
	await open(PROGRAM, "plane2.nc");
	machine.notifyMachineProfilesChanged();
	await new Promise(resolve => setTimeout(resolve, 30));
	const saved = host.context.workspaceState.get("kaijuVision.settingsByDocument");
	assert.deepEqual([saved[first.uri.toString()].plane, saved[empty.uri.toString()]], ["iso", undefined]);
	await host.showEditor(first);
	await visionCommand();
	assert.equal(data().options.plane, "iso");
});

test("a machine that becomes unavailable during playback brings the report back once it's there", async () => {
	await open(PROGRAM, "machine.nc");
	await panel.receive({ type: "startVisionPlayback" });
	const use = async id => {
		if (id) configurationValues.set("kaijuNC.machineProfiles.defaultProfile", id);
		else configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
		machine.notifyMachineProfilesChanged();
		await new Promise(resolve => setTimeout(resolve, 30));
	};
	await use("gone");
	assert.match(panel.webview.html, /Machine unavailable/);
	await use();
	assert.doesNotMatch(panel.webview.html, /Machine unavailable/);
	assert.equal(lastX(), 10);
});

test("a closed file opened again with other text no longer matches the report", async () => {
	const document = await open(PROGRAM, "reopened.nc");
	const reopen = async source => {
		vscode.workspace.textDocuments.splice(vscode.workspace.textDocuments.findIndex(item => item.uri.toString() === document.uri.toString()), 1);
		const next = host.makeTextDocument(source, "reopened.nc");
		assert.equal(next.version, document.version);
		await host.showEditor(next, 2);
		return link().stale;
	};
	assert.equal(await reopen(PROGRAM), false);
	assert.equal(await reopen(`(NEW FIRST LINE)\n${PROGRAM}`), true);
});

test("a new untitled program gets nothing saved for the last one of that name", async () => {
	const untitled = source => {
		const document = host.makeTextDocument(source, "x");
		document.uri = { ...host.makeUri("untitled:Untitled-1"), scheme: "untitled" };
		return document;
	};
	const source = "#1=2.\nG21 G90 G17\nG0 X0 Y0\nG1 X#1 F100.\nM30";
	const old = untitled(source);
	await host.showEditor(old);
	await visionCommand();
	await change("saveMacroInputs", { overrideProgramInitialValues: true }, { macroInputs: { "#1": 55 }, overrideProgramInitialValues: true });
	await change("saveOffsets", {}, { offsets: { G54: { x: 300, y: 0, z: 0 } } });
	assert.deepEqual([lastX(), machine.getDocumentWorkOffsets(old).G54.x], [55, 300]);
	panel.close();
	vscode.workspace.textDocuments.splice(vscode.workspace.textDocuments.indexOf(old), 1);
	await host.fire("closeDocument", old);
	const next = untitled(source);
	await host.showEditor(next);
	await visionCommand();
	assert.deepEqual([lastX(), machine.getDocumentWorkOffsets(next)], [2, undefined]);
});

test("a called file is linked, followed and noticed when it changes", async () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-vision-"));
	try {
		const inFolder = (name, source) => {
			const file = path.join(folder, name);
			fs.writeFileSync(file, source);
			const document = host.makeTextDocument(source, name);
			document.uri = { ...host.makeUri(`file://${file}`), fsPath: file, path: file };
			document.fileName = file;
			vscode.workspace.textDocuments.push(document);
			return document;
		};
		const SUB = "O2000\nG1 X5. F100.\nG1 X6.\nM99";
		const main = inFolder("O1.nc", "O1\nG21 G90 G17\nG0 X0 Y0\nIF [#1 NE 7] GOTO 10\nM98 P2000\nN10 G1 X50. F100.\nM30");
		const sub = inFolder("O2000.nc", SUB);
		await host.showEditor(main);
		await visionCommand();
		assert.ok(!data().rows.some(row => row.external), "not called without the macro's value");
		await change("saveMacroInputs", {}, { macroInputs: { "#1": 7 } });
		const row = data().rows.find(item => item.external && item.end?.x === 6);
		const shown = [];
		const { showTextDocument } = vscode.window;
		vscode.window.showTextDocument = async document => { const editor = host.editorFor(document, 0); shown.push([document, editor]); return editor; };
		await panel.receive({ type: "openVisionMove", lineNumber: row.lineNumber - 1, run: row.lineRun, externalUri: row.external.uri, externalLine: row.external.lineNumber });
		vscode.window.showTextDocument = showTextDocument;
		assert.deepEqual(shown.map(([document, editor]) => [document, editor.selection.active.line]), [[sub, 2]], "a move that only runs with Vision's value opens");

		await change("setVisionLive", { live: true });
		await host.showEditor(sub, 2);
		assert.deepEqual([link().stale, link().target.start], [false, 2]);
		await host.fire("changeDocument", { document: sub, contentChanges: [] });
		assert.equal(link().stale, false, "a save changes nothing");
		await panel.receive({ type: "visionReady" });
		assert.equal(link().target.uri, sub.uri.toString(), "a refreshed page still follows the called file");
		await edit(sub, SUB.replace("G1 X5.", "(ONE)\nG1 X5."));
		assert.equal(link().stale, true);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});

test("playback takes as long as Chronoblade says, with work offsets and its CSS unit", async () => {
	const totals = async (source, name, offsets) => {
		const document = await open(source, name);
		if (offsets) await change("saveOffsets", {}, { offsets });
		await panel.receive({ type: "startVisionPlayback" });
		const executionTrace = trace.getDetailedExecutionTrace(document, { includeExecutionEntries: true });
		const { summary } = analyzeChronobladeRange(document, undefined, getChronobladeOptions(document, { executionTrace }));
		return [data().playback.steps.reduce((sum, [, , seconds]) => sum + seconds, 0), summary.totalTimeSeconds].map(value => value.toFixed(2));
	};
	const [played, reported] = await totals("G21 G90 G17 G94\nT1 M6\nG54 G0 X10. Y0\nG1 Z5. F100.\nX50.\nM30", "offsets.nc", { G54: { x: 0, y: 0, z: 300 } });
	assert.equal(played, reported, "no travel from Vision's assumed start");
	// Like VS Code, a setting nobody has set reads as its default.
	const { getConfiguration } = vscode.workspace;
	vscode.workspace.getConfiguration = (section, scope) => {
		const config = getConfiguration(section, scope);
		if (section !== "kaijuNC.vision") return config;
		return { ...config, get: (key, fallback) => key === "cssSurfaceSpeedUnit" ? "program" : config.get(key, fallback), inspect: key => ({ defaultValue: key === "cssSurfaceSpeedUnit" ? "program" : undefined }) };
	};
	configurationValues.set("kaijuNC.chronoblade.cssSurfaceSpeedUnit", "sfm");
	const LATHE = "G21 G18 G40 G99\nT0101\nG50 S3000\nG96 S200 M3\nG0 X40. Z2.\nG1 Z-30. F0.2\nM30";
	const feet = await totals(LATHE, "css.nc");
	configurationValues.set("kaijuNC.chronoblade.cssSurfaceSpeedUnit", "mPerMin");
	const metres = await totals(LATHE, "css2.nc");
	configurationValues.delete("kaijuNC.chronoblade.cssSurfaceSpeedUnit");
	vscode.workspace.getConfiguration = getConfiguration;
	assert.deepEqual([feet[0], metres[0]], [feet[1], metres[1]]);
	assert.notEqual(feet[0], metres[0]);
});

test("a chamfer's ,C is no C axis in the readout", async () => {
	const axes = async (source, name) => { await open(source, name); return data().programAxes; };
	assert.deepEqual(await axes("G18 G0 X50. Z0\nG1 Z-20. ,C1. F0.2\nG1 X60.\nM30", "chamfer.nc"), ["x", "z"]);
	assert.deepEqual(await axes("(#1 = C1)\n#2=FIX[1.5]\nG0 Z #c1\nM30", "names.nc"), ["z"]);
	assert.deepEqual(await axes("G0 X50. C90.\nM30", "caxis.nc"), ["x", "c"]);
});

test("the page keeps its view for the same program, and what is hidden until Vision is run again", async () => {
	const TOOLS = "G21 G90 G17\nT1 M6\nG0 X0 Y0 Z5.\nG1 X10. F100.\nT2 M6\nG1 Y20.\nM30";
	const read = saved => {
		const page = runVision(panel.webview.html, { dualView: true, sharedAxis: "x", ...saved });
		const vm = require("node:vm");
		return code => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, page.context));
	};
	const document = await open(TOOLS, "kept.nc");
	const { reportKey, reportRun } = data();
	const worldPan = { x: 8, y: 9, z: 1 };
	const saved = { reportKey, reportRun, viewport: { plane: "xy", zoom: 6 }, worldPan, hiddenItems: { tools: ["T2"], wcs: [] }, openPanelId: "macroPanel" };
	const state = "{ zoom, off: visibilityInputs.tools.filter(input => !input.checked).map(input => input.value), open: panels.filter(([, panel]) => panel.classList.contains('open')).map(([, panel]) => panel.id) }";
	await change("setVisionLive", { live: true });
	assert.deepEqual(read(saved)(state), { zoom: 6, off: ["T2"], open: ["macroPanel"] }, "a refresh");
	assert.deepEqual(read({ ...saved, hiddenItems: { tools: ["__none", "T1", "T2"], wcs: [] } })(state).off, [], "never an empty view");
	await host.showEditor(document);
	await visionCommand();
	assert.deepEqual(read(saved)(state), { zoom: 6, off: [], open: [] }, "run again");
	await open(PROGRAM, "other.nc");
	assert.deepEqual(read(saved)(state), { zoom: 1, off: [], open: [] }, "another program");
});
