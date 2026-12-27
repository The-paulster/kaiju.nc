// Vision's real-time playback. Its own file: the Vision panel is module state.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { vscode, makeDocument } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const { analyzeChronobladeRange, analyzeVisionRange } = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { numberLineRuns } = require("../src/kaijuVision/link");
const { makePlaybackSteps } = require("../src/kaijuVision/playback");
const { loadRenderer, runVision } = require("./example-webview-harness");

// Feed moves of 10, 20 and 10.5 seconds, with macro maths and a 4-second dwell.
const PROGRAM = [
	"G21 G90 G17", "G0 X0 Y0 Z0",
	"N10 G1 X10. F60.", "#1=5", "G4 X4.", "N20 G1 Y20.", "G2 X20. Y10. R10. F90.", "M30"
].join("\n");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute" };
const LATHE = { machineMode: "lathe", xAxisMode: "diameter", defaultFeedMode: "perMinute" };

function analyze(document, machineMode) {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	const options = { ...getVisionOptions(document, { plane: "xy" }), ...machineMode, showLabels: false };
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true, includePlaybackData: true, includeDecompositionData: true });
	const analysisOptions = { ...options, executionTrace: trace };
	const result = analyzeVisionRange(document, undefined, analysisOptions);
	numberLineRuns(result.rows, trace.executionEntries);
	return { options, trace, result, steps: makePlaybackSteps(document, undefined, analysisOptions) };
}

function openPage(document, { saved, machineMode = MILL, steps } = {}) {
	const analysis = analyze(document, machineMode);
	const html = loadRenderer("src/kaijuVision/webview.js", "renderVisionHtml")(document, "whole", { ...analysis.options, playbackAutoStart: true },
		Object.assign(analysis.result, { executionTrace: analysis.trace, playbackSteps: steps || analysis.steps }));
	const page = runVision(html, { ...saved, dualView: true, sharedAxis: "x" });
	const run = code => vm.runInContext(code, page.context);
	run("window.cancelAnimationFrame = () => {}; window.requestAnimationFrame = callback => { if (callback !== advancePlayback) callback(); return 1; }; dualView = false;");
	page.run = run;
	let now = 0;
	// Plays for some seconds in frames of 0.1.
	page.play = (seconds, speed = "1") => {
		page.get("playbackSpeed").value = speed;
		run("setPlaybackPlaying(true)");
		run(`playback.frameTime = ${now}`);
		for (let frame = 0; frame < Math.round(seconds * 10); frame++) run(`advancePlayback(${now += 100})`);
	};
	page.pause = () => run("setPlaybackPlaying(false)");
	page.line = () => run("playback.entries[playback.cursor].lineNumber + 1");
	page.position = () => JSON.parse(run("JSON.stringify(getCurrentPlaybackPosition(getProjectedPlaneData('xy', planes.xy)))"));
	page.dot = () => JSON.parse(run("JSON.stringify(getCurrentPlaybackDot(getProjectedPlaneData('xy', planes.xy)).point)"));
	page.time = () => page.get("playbackTime").textContent;
	return page;
}

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.11, `${message || ""} ${actual} is about ${expected}`);

test("each step the page plays has its place in the run, and its line", () => {
	const page = openPage(makeDocument("G21 G90\nG0 X0. Y0. Z0.\n#1=1\nWHILE[#1LE3]DO1\nG1 X#1 F60.\n#1=#1+1\nEND1\nM30"));
	const entries = JSON.parse(page.run("JSON.stringify(playback.entries)"));
	assert.deepEqual(entries.map(entry => entry.executionIndex), entries.map((_, index) => index));
	assert.equal(entries.filter(entry => entry.lineNumber === 4).length, 3);
});

test("steps are Chronoblade's times, each move with its Vision move", () => {
	const folder = path.join(__dirname, "../examples");
	for (const file of fs.readdirSync(folder).filter(name => name.endsWith(".nc"))) {
		const document = makeDocument(fs.readFileSync(path.join(folder, file), "utf8"));
		const { steps, result, trace } = analyze(document);
		const { summary } = analyzeChronobladeRange(document, undefined, { ...getChronobladeOptions(document), executionTrace: trace });
		assert.ok(Math.abs(steps.reduce((total, [, , seconds]) => total + (seconds || 0), 0) - summary.totalTimeSeconds) < 0.001, `${file}: total`);
		assert.equal(steps.filter(([, , seconds]) => seconds === null).length, summary.unknownTimeRows, `${file}: untimed`);
		const moves = new Map();
		for (const row of result.rows.filter(item => item.type === "motion")) moves.set(row.executionIndex, [...moves.get(row.executionIndex) || [], row]);
		const used = new Map();
		for (const [index, isMotion, seconds] of steps.filter(step => step[1])) {
			const row = moves.get(index)[used.get(index) || 0];
			used.set(index, (used.get(index) || 0) + 1);
			if (seconds !== null) assert.ok(Math.abs(row.timeSeconds - seconds) < 0.000001, `${file}: move ${index}`);
			assert.ok(isMotion);
		}
	}
});

test("the dot moves along a move in its time, at the chosen speed", () => {
	const page = openPage(makeDocument(PROGRAM));
	assert.equal(page.run("playback.playing"), false, "playback opens paused");
	assert.equal(page.line(), 1);
	page.play(5);
	assert.equal(page.line(), 3);
	near(page.position().x, 5);
	near(page.dot().x, 5);
	assert.equal(page.time(), "0:05 / 0:44");
	page.play(2, "2");
	near(page.position().x, 9, "twice as fast");
	page.play(0.6, "2");
	assert.equal(page.line(), 5, "the macro line takes no time; the dwell holds");
	near(page.dot().x, 10);
	assert.equal(page.run('playback.macroValues.get("#1")'), 5);
});

test("a drawn path grows to the dot and the rest stays hidden", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.play(5);
	page.run("renderFrame()");
	const index = page.run("playback.motionIndexByExecutionIndex.get(playback.cursor)");
	assert.equal(page.run("playback.currentMotionIndex"), index - 1, "the retained path leaves the current move out");
	const drawn = JSON.parse(page.run("JSON.stringify(getPlaybackPath(playback.progress.step.row, playback.progress.fraction))"));
	near(drawn.at(-1).x, 5);
	assert.match(page.run("renderPlaybackProgress(planes.xy, getVisibilityState(), false, 1)"), /<polyline[^>]* points="[^"]+"/);
	page.run('setPlaybackCursor(playback.cursor)');
	page.run("renderFrame()");
	assert.equal(page.run("playback.currentMotionIndex"), index, "stepping to it draws it whole");
	assert.equal(page.run("renderPlaybackProgress(planes.xy, getVisibilityState(), false, 1)"), "");
});

test("a frame drawn during a drag stays where the drag is", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.play(5);
	page.run("renderFrame()");
	const left = () => page.run("viewStateByKey.get('primary').bounds.minX");
	const start = left();
	page.run("dragState = { plane: planes.xy, pendingProjectedPan: { x: -7, y: 0 }, startWorldPan: { ...worldPan } }; renderFrame(); renderFrame()");
	near(left(), start - 7, "panning");
	page.run("var drawn = 0; renderViewport = () => drawn++; previewIsoRotation = () => true; dragState = { rotated: true }");
	const readout = page.get("playbackPositionReadout");
	const before = readout.innerHTML;
	page.play(1);
	assert.equal(page.run("drawn"), 0, "rotating keeps to the preview");
	assert.notEqual(readout.innerHTML, before, "with the position up to date");
	page.run("dragState = undefined; renderFrame()");
	assert.equal(page.run("drawn"), 1);
});

test("positions along an arc are read from the path, and X as a diameter on a lathe", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.play(39.2);
	assert.equal(page.line(), 7);
	const { x, y } = page.position();
	near(Math.hypot(x - 10, y - 10), 10, "on the arc");
	assert.ok(x > 11 && y > 11, "between its ends");
	const lathe = openPage(makeDocument("G18 G21\nG0 X40. Z0\nG1 X20. Z-10. F60.\nM30"), { machineMode: LATHE });
	const total = lathe.run("getPlaybackSteps().total");
	lathe.play(Math.round(total * 5) / 10);
	near(lathe.position().x, 30, "halfway");
});

test("along an arc in a turned polar shape, X and C are the program's", () => {
	const source = c => `G0 X60. Z1.\nG0 C${c}.\nG12.1\nG1 X40. C-8. F600.\nG3 X40. C8. R8. F60.\nG1 X60. C0.\nG13.1\nM30`;
	const read = c => {
		const page = openPage(makeDocument(source(c)), { machineMode: { ...LATHE, machineMode: "latheDiameter" } });
		return JSON.parse(page.run(`JSON.stringify([0.25, 0.5, 0.8].map(fraction => {
			const row = data.rows.find(item => item.lineNumber === 5 && item.type === "motion");
			const { x, y } = getPlaybackProgressPosition({ step: { row }, fraction });
			return [x, y].map(value => Math.round(value * 1e6) / 1e6 + 0);
		}))`));
	};
	const straight = read(0);
	assert.ok(straight[1][0] > 50 && Math.abs(straight[1][1]) < 1e-6, "half way round, X is out by the radius");
	for (const c of [30, 90, 200]) assert.deepEqual(read(c), straight, `C${c}`);
});

test("pausing keeps the place, seeking plays on from there, and the end stops", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.play(5);
	page.pause();
	const before = page.position().x;
	page.play(1);
	near(page.position().x, before + 1);
	page.run("setPlaybackCursor(4)");
	assert.equal(page.time(), "0:14 / 0:44", "after the dwell");
	page.play(5);
	assert.equal(page.line(), 6);
	near(page.position().y, 5);
	page.play(60);
	assert.equal(page.run("playback.playing"), false);
	assert.equal(page.line(), 8);
	assert.equal(page.time(), "0:44 / 0:44");
	page.play(5);
	assert.equal(page.line(), 3, "playing again starts over");
});

test("a move without a known time takes one step at any speed", () => {
	const page = openPage(makeDocument(PROGRAM), { steps: [[2, true, null], [5, true, 20]] });
	assert.equal(page.time(), "0:00 / 0:20 + ?");
	assert.match(page.get("playbackTime").title, /1 moves or events/);
	page.play(0.2, "100");
	assert.equal(page.line(), 3);
	assert.ok(page.position().x > 5 && page.position().x < 6);
	page.play(0.2, "100");
	assert.equal(page.line(), 6);
});

test("Steps plays one event at a time, as before", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.run("window.setInterval = (callback, ms) => { stepped = [callback, ms]; return 1; }; var stepped;");
	page.get("playbackSpeed").value = "0";
	page.run("setPlaybackPlaying(true)");
	assert.equal(page.run("stepped[1]"), 350);
	page.run("stepped[0](); stepped[0](); stepped[0]()");
	assert.equal(page.line(), 4, "every event, macro lines too");
	assert.equal(page.run("playback.progress"), undefined);
});

test("Steps with Isolate plays only its lines, macro lines too", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.run("window.setInterval = callback => { step = callback; return 1; }; var step;");
	page.get("playbackSpeed").value = "0";
	const visit = (...ranges) => {
		page.run(`setLineFilter(${JSON.stringify({ uri: "", start: ranges[0][0], end: ranges.at(-1)[1], ranges: ranges.map(([start, end]) => ({ start, end })), name: "it" })}); setPlaybackCursor(0); setPlaybackPlaying(true)`);
		const lines = [];
		for (let count = 0; count < 10 && page.run("playback.playing"); count++) { page.run("step()"); lines.push(page.line()); }
		return lines;
	};
	assert.deepEqual(visit([2, 4]), [3, 4, 5, 5]);
	assert.deepEqual(visit([2, 2], [5, 6]), [3, 6, 7, 7], "nothing between two parts");
});

test("Isolate plays only its lines", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.run('setLineFilter({ uri: "", start: 5, end: 7, name: "N20" })');
	assert.equal(page.time(), "0:00 / 0:30");
	page.play(1);
	assert.equal(page.line(), 6);
	page.run('setLineFilter({ uri: "", start: 2, end: 4, name: "N10" })');
	assert.equal(page.run("playback.progress"), undefined);
	assert.equal(page.time(), "0:14 / 0:14", "the cursor is past it");
	page.pause();
	page.play(3);
	assert.equal(page.line(), 3, "so it starts over");
	page.play(20);
	assert.equal(page.line(), 5, "and ends with it");
});

test("a called subprogram's dwell plays with the block that calls it", () => {
	const page = openPage(makeDocument("G0 X0\nN10 G1 X1. F60.\nM98 P100\nN20 G1 X9.\nM30\nO100\nG4 X3.\nM99"));
	page.run('setLineFilter({ uri: "", start: 1, end: 2, name: "N10" })');
	assert.equal(page.time(), "0:00 / 0:04");
});

test("a pecking cycle's moves are played one by one", () => {
	const page = openPage(makeDocument("G21 G90 G17\nG0 X0 Y0 Z10.\nG98 G83 Z-20. R2. Q5. F60.\nG80\nM30"));
	page.play(3);
	const first = page.position().z;
	assert.ok(first < 2 && first > -5, `drilling the first peck: ${first}`);
	page.play(6);
	assert.ok(page.position().z < first);
	assert.ok(page.run("playback.progress.step.rows.length") >= 2, "the block's earlier moves stay drawn");
	assert.equal(page.line(), 3);
});

test("the chosen speed is kept", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.get("playbackSpeed").value = "10";
	page.get("playbackSpeed").listeners.change();
	const saved = JSON.parse(page.run("JSON.stringify(vscode.getState())"));
	assert.equal(saved.playbackSpeed, "10");
	assert.equal(openPage(makeDocument(PROGRAM), { saved }).get("playbackSpeed").value, "10");
});

test("a hidden tab's missing frames don't jump ahead", () => {
	const page = openPage(makeDocument(PROGRAM));
	page.play(1);
	page.run("advancePlayback(600000)");
	near(page.position().x, 1.25);
});

test("the panel prepares the steps with the playback it opens", async () => {
	let receive;
	const webview = { html: "", onDidReceiveMessage: handler => { receive = handler; }, async postMessage() {} };
	vscode.window.createWebviewPanel = () => ({ webview, onDidDispose() {}, reveal() {} });
	await host.activate();
	await host.showEditor(host.makeTextDocument(PROGRAM, "playback.nc"), 0);
	await vscode.commands.executeCommand("kaijuNC.vision");
	const payload = () => JSON.parse(webview.html.match(/id="vision-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
	assert.equal(payload().playback, undefined, "an ordinary report has none");
	await receive({ type: "startVisionPlayback" });
	assert.equal(payload().playback.steps.filter(([, isMotion]) => isMotion).length, 3);
	for (const item of host.context.subscriptions) item?.dispose?.();
});

test("playback shows which way the tool points, turning with the table", () => {
	const rotaryAxes = [{ letter: "C", carries: "table", axis: [0, 0, 1], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 3600 }, { letter: "A", carries: "table", axis: [1, 0, 0], pivot: [0, 0, 0], positive: "rightHanded", rapidRate: 3600 }];
	const document = makeDocument("G21 G90 G17\nG0 X10. Y0. Z0. A90. C0.\nG1 X10. C180. F1080.\nM30");
	const page = openPage(document, { machineMode: { ...MILL, rotaryAxes } });
	const tool = () => JSON.parse(page.run("JSON.stringify(getCurrentPlaybackDot(getProjectedPlaneData('xy', planes.xy)).tool.row.toolAxis)"));
	page.play(5);
	// Halfway round the tool points along X, neither shortened nor through the part.
	const halfway = tool();
	assert.ok(Math.abs(Math.hypot(...halfway) - 1) < 1e-9 && Math.abs(halfway[0]) > 0.95, String(halfway));
	assert.match(page.run("renderPlaybackDotSvg(getCurrentPlaybackDot(getProjectedPlaneData('xy', planes.xy)), 1)"), /playback-tool-axis/);
});
