// Programs in other files: what they are read as, what the trace does when they change,
// and how every tool names their lines. Its own file: the panels are module state.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();
const trace = require("../src/MetaExecutionTrace");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { getMotionOptions } = require("../src/MetaMachineMode");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildNMap } = require("../src/kaijuNMap/model");
const { makeTraceTooltip } = require("../src/kaijuTrace/statusBar");
const vm = require("node:vm");
const { runVision } = require("./example-webview-harness");

const HEAD = "O0001\nG21 G90 G54\nG0 X0. Y0. Z5.\n";
const DETAIL = { includeDecompositionData: true };
const folders = [];

// The reports open in panels, by their command.
const panels = {};
vscode.window.createWebviewPanel = viewType => panels[viewType] = {
	posted: [],
	webview: { html: "", onDidReceiveMessage(handler) { panels[viewType].receive = handler; }, postMessage: async message => { panels[viewType].posted.push(message); return true; } },
	onDidDispose() {}, reveal() {}
};
const visionPanel = () => panels[Object.keys(panels).find(name => /vision/i.test(name))];
const visionData = () => JSON.parse(/id="vision-data"[^>]*>([\s\S]*?)<\/script>/.exec(visionPanel().webview.html)[1]);
async function openVision(document) {
	await host.showEditor(document, 0);
	await vscode.commands.executeCommand("kaijuNC.vision");
	return visionData();
}

test.before(() => {
	configurationValues.set("kaijuNC.trace.debounceMs", 50);
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	return host.activate();
});
test.after(() => {
	for (const item of host.context.subscriptions) item?.dispose?.();
	for (const folder of folders) fs.rmSync(folder, { recursive: true, force: true });
});
test.beforeEach(() => { vscode.workspace.textDocuments = []; vscode.window.visibleTextEditors = []; });

// Writes the files to a folder of their own and gives the path of one.
function put(files) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-called-"));
	folders.push(folder);
	for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
	return name => path.join(folder, name);
}
// A file as an editor has it, open or not.
function read(filePath, { isOpen = true, languageId = "gcode" } = {}) {
	const document = makeDocument(fs.readFileSync(filePath, "utf8").replace(/\r\n|\r/g, "\n"), { fsPath: filePath, fileName: filePath });
	Object.assign(document, { languageId, uri: vscode.Uri.file(filePath) });
	if (isOpen) vscode.workspace.textDocuments.push(document);
	return document;
}
async function edit(document, text) {
	const { lineAt, lineCount, getText } = makeDocument(text);
	Object.assign(document, { lineAt, lineCount, getText, version: document.version + 1 });
	await host.fire("changeDocument", { document, contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), text: "" }] });
}
const moves = (document, result = trace.buildExecutionTrace(document, DETAIL)) => analyzeVisionRange(document, undefined, { ...getMotionOptions(document), executionTrace: result }).rows
	.filter(row => row.type === "motion").map(row => `${row.external ? `${row.external.name}:${row.external.lineNumber + 1}` : row.lineNumber} X${row.end.x} Y${row.end.y} Z${row.end.z}`);
const traced = document => host.waitFor(() => trace.getExecutionTrace(document) && trace.getExecutionTrace(document).status !== "running", "the trace ends").then(() => trace.getExecutionTrace(document));

test("a called file's names are the macros its own header gives them", () => {
	const at = put({
		"MAIN.nc": `(#500 = DEPTH)\n(#501 = MAIN ONLY)\n${HEAD}#depth=20.\n#510=2.\n#520=7.\nM98 P2000\nG1 X#510 Y#main_only\nM30`,
		"O2000.nc": "O2000\n(#510 = DEPTH)\n(#520 = DEPTH 2)\nG1 Z-#depth F100.\nX#Depth_2\n#DEPTH=3.\n#main_only=9.\nM99"
	});
	const document = read(at("MAIN.nc"));
	assert.deepEqual(moves(document), ["O2000.nc:4 X0 Y0 Z-2", "O2000.nc:5 X7 Y0 Z-2", "10 X3 Y9 Z-2"]);
	assert.deepEqual(trace.buildExecutionTrace(document, DETAIL).problems, []);
});

test("which file a number means doesn't depend on what was called before", () => {
	const files = {
		"O2000.nc": "O2000\nG1 X20. F100.\nM98 P2200\nM99\nO2100 (OLD COPY)\nG1 Z-9.\nM99\nO2200\nG1 Y3.\nM99",
		"O2100.nc": "O2100\nG1 Z-1. F100.\nM99", "O2200.nc": "O2200\nG1 Y8.\nM99"
	};
	const order = calls => { const at = put({ ...files, "MAIN.nc": `${HEAD}${calls}\nM30` }); return moves(read(at("MAIN.nc"))); };
	assert.deepEqual(order("M98 P2100\nM98 P2000"), ["O2100.nc:2 X0 Y0 Z-1", "O2000.nc:2 X20 Y0 Z-1", "O2000.nc:9 X20 Y3 Z-1"]);
	assert.deepEqual(order("M98 P2000\nM98 P2100"), ["O2000.nc:2 X20 Y0 Z5", "O2000.nc:9 X20 Y3 Z5", "O2100.nc:2 X20 Y3 Z-1"], "a file's own program comes first for its own calls only");
});

test("a program without its O number is looked for once in a run", () => {
	const at = put({ "MAIN.nc": "#1=0\nWHILE[#1LT200]DO1\nM98 P2000\n#1=#1+1\nEND1\nM30", "O2000.nc": "G1 X1. F100.\nM99" });
	const document = read(at("MAIN.nc"));
	const { readdirSync } = fs;
	let listings = 0;
	fs.readdirSync = (...args) => { listings++; return readdirSync(...args); };
	try {
		assert.equal(trace.buildExecutionTrace(document).status, "ready");
	} finally {
		fs.readdirSync = readdirSync;
	}
	assert.ok(listings <= 2, `${listings} listings`);
});

test("an IF without ENDIF in a called file is told on the call, once", () => {
	const at = put({
		"MAIN.nc": `${HEAD}M98 P2000 L2\nM98 P2000\nM30`,
		"O2000.nc": "O2000\nG1 X5. F100.\nIF[1 GT 2] THEN\nZ-30.\nM99\nO2001\nIF[1 GT 2] THEN\nM99"
	});
	const document = read(at("MAIN.nc"));
	const { problems } = trace.buildExecutionTrace(document, DETAIL);
	assert.deepEqual(problems.map(({ lineNumber, message }) => [lineNumber, message]), [[3, "O2000.nc, line 3: IF THEN has no matching ENDIF."]], "not the one in O2001, which isn't called");
	let found;
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	assert.deepEqual(found.filter(item => /ENDIF/.test(item.message)).map(item => [item.range.start.line, item.range.start.character, item.severity]), [[3, 0, vscode.DiagnosticSeverity.Error]]);
});

test("a called file's lines are the editor's, whatever they end in", () => {
	const lines = ["%", "O2000", "G1 Z-1. F100.", "X10.", "Y10.", "M99", "%"];
	for (const [name, end, numbers] of [["CRLF", "\r\n", [3, 4, 5]], ["CR", "\r", [3, 4, 5]], ["LF CR CR", "\n\r\r", [7, 10, 13]], ["CR CR LF", "\r\r\n", [5, 7, 9]]]) {
		const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nM98 P2100\nM30`, "O2000.nc": lines.join(end), "SUBS.nc": lines.join(end).replace("O2000", "O2100").replace("Z-1.", "Z-2.") });
		const ends = ["X0 Y0 Z-1", "X10 Y0 Z-1", "X10 Y10 Z-1"];
		const expected = [...ends.map((end, index) => `O2000.nc:${numbers[index]} ${end}`), ...numbers.map(line => `SUBS.nc:${line} X10 Y10 Z-2`)];
		assert.deepEqual(moves(read(at("MAIN.nc"))), expected, name);
	}
});

test("Decomposition leaves out the O number of a called program", async () => {
	for (const top of ["", "%\n", "(SUB)\n\n"]) {
		const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nM98 P2000\nM30`, "O2000.nc": `${top}O2000 (DRILL)\nG1 X5. F100.\nM99` });
		const result = await decomposeDocument(read(at("MAIN.nc")), { promptForUnknownMacros: false });
		const text = typeof result === "string" ? result : result.text || result.content;
		assert.equal((text.match(/^O2000/gm) || []).length, 0, JSON.stringify(top));
		assert.equal((text.match(/^G01 X5/gm) || []).length, 2);
	}
});

test("N Map counts calls into the document from another file", () => {
	const at = put({
		"MAIN.nc": `${HEAD}N10 M98 P2000\nN20 G1 X50. F200.\nN30 M30\nO3000 (HOLE)\nG1 Z-1. F100.\nN5 G0 Z5.\nM99`,
		"O2000.nc": "O2000\nM98 P3000\nG0 X2.\nM98 P3000 L2\nM98 P3000 H5\nM99"
	});
	const document = read(at("MAIN.nc"));
	const { blocks } = buildNMap(document, trace.buildExecutionTrace(document, { recordPath: true }));
	assert.deepEqual(blocks.map(({ name, runs, next }) => [name, runs, next?.count]), [["Start", 1, 1], ["N10", 1, 1], ["N20", 1, 1], ["N30", 1, 0], ["O3000", 3, 3], ["N5", 4, undefined]]);
});

test("a program is traced again when a file it ran is edited behind its tab, or while it runs", async () => {
	const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nG0 X#101\nM30`, "OTHER.nc": "G0 X1.\nM30", "O2000": "O2000\n#101=1.\nM99" });
	const [main, other] = [read(at("MAIN.nc")), read(at("OTHER.nc"))];
	const sub = read(at("O2000"), { languageId: "plaintext" });
	const value = async () => (await traced(main)).lineMacroHistories.get("4:#101").values;
	await host.showEditor(main);
	assert.deepEqual(await value(), [1]);
	await host.showEditor(sub);
	await edit(sub, "O2000\n#101=2.\nM99");
	assert.equal(trace.getExecutionTrace(main).status, "running");
	assert.deepEqual(await value(), [2], "its tab is behind the called file's");
	const before = trace.getExecutionTrace(main);
	await edit(other, "G0 X2.\nM30");
	assert.equal(trace.getExecutionTrace(main), before, "other files change nothing");

	const loop = `${HEAD}#1=0\nWHILE[#1LT4000]DO1\n#1=#1+1\nEND1\nM98 P2000\nG0 X#101\n#2=0\nWHILE[#2LT4000]DO1\n#2=#2+1\nEND1\nM30`;
	// Edited right after the run has read it. A new version, so that it reads the text again.
	const { getText } = sub;
	sub.version++;
	const edited = new Promise((resolve, reject) => {
		sub.getText = (...args) => {
			sub.getText = getText;
			setImmediate(() => {
				const { status } = trace.getExecutionTrace(main);
				edit(sub, "O2000\n#101=3.\nM99").then(() => resolve(status), reject);
			});
			return getText(...args);
		};
	});
	await edit(main, loop);
	assert.equal(await edited, "running");
	assert.deepEqual((await traced(main)).lineMacroHistories.get("8:#101").values, [3]);
});

test("Alert puts a called file's findings on the call, one for each of its lines", () => {
	const SUBS = {
		motion: "O2000\nG1 Z-1.\nG2 X10. Y0. I3. J0. F100.\nX20. Y5. I1. J1.\nG1 X30. ,R2.\nX30. Y-9. F0.\nM99",
		safety: "O2000\nT2 M6\nS9000 M3\nG1 Z-1. F900.\nG1 X5. F2000.\nM5\nX9.\nM99"
	};
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...require("../src/MetaMachineMode").GENERIC_MACHINE_PROFILE, id: "shop", label: "Shop", machineMode: "mill", toolChangeZ: 100, maxCuttingFeed: 500,
		safety: undefined, spindleWarningRpm: 5000, warnMillSpindleStopped: true }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	try {
		const alerts = document => {
			let found;
			updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
			return found.filter(item => !/calls? .*Trace/.test(item.message));
		};
		const main = "O0001\nG21 G90 G54\nS1000 M3\nG0 X0. Y0. Z50.\n N10 M98 P2000 (SUB)\nM98 P2000\nM30";
		for (const [name, sub] of Object.entries(SUBS)) {
			const inline = alerts(makeDocument(`${main}\n${sub}`, { uri: `${name}.nc` })).filter(item => item.range.start.line >= 7);
			const outside = alerts(read(put({ "MAIN.nc": main, "O2000.nc": sub })("MAIN.nc")));
			assert.ok(inline.length >= 4, `${name}: ${inline.length}`);
			assert.deepEqual(outside.map(item => item.message).sort(), inline.map(item => `O2000.nc, line ${item.range.start.line - 6}: ${item.message}`).sort(), name);
			assert.deepEqual([...new Set(outside.map(({ range }) => JSON.stringify([range.start.line, range.start.character, range.end.line, range.end.character])))], ["[4,1,4,14]"], "the whole call that ran first");
		}
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
});

// The caller alone, as the one-file version and as two files.
const CALLER = "O0001\nG21 G90 G54\nT1 M6\nS1000 M3\nG0 Z50.\nM98 P2000\nG65 P2100 A1.\nM30";
const CALLED = { "O2000.nc": "O2000\n(#510 = DEPTH)\nG0 X10. Y20.\nG1 Z-#depth F100.\nT2 M6\nG81 X#3 Z-3. R1. F100.\nG80\nM99", "O2100.nc": "O2100\nG1 X#1 Z-#2 F#101\nM98 P2200\nM99\nO2200\nY#4\nM99" };

test("Vision counts the axes and macros of called files, and names their lines", async () => {
	const main = read(put({ "MAIN.nc": CALLER, ...CALLED })("MAIN.nc"));
	const found = await openVision(main);
	assert.deepEqual(found.programAxes, ["x", "y", "z"]);
	assert.deepEqual(found.macroVariables.map(({ macro }) => macro), ["#3", "#101", "#510"], "not #1 to #33 of a macro call: they are its arguments");
	assert.deepEqual((await openVision(read(put({ "MAIN.nc": `${CALLER}\n${Object.values(CALLED).join("\n").replace("#depth", "#510")}` })("MAIN.nc")))).programAxes, ["x", "y", "z"]);

	await openVision(main);
	const page = runVision(visionPanel().webview.html).context;
	const run = code => vm.runInContext(code, page);
	run('analysisModeSelect.value = "trace"; lineDataSelect.value = "source"');
	const label = code => run(`(row => [getVisionLineLabel(row), makePointHoverHtml(row.end || row.position, row, false), makeMoveHoverHtml([row])].map(text => (text.match(/O2\\d00\\.nc:\\d+|\\bL\\d+/) || [""])[0]))(data.rows.find(row => row.sourceLine === "${code}" && row.points))`);
	assert.deepEqual([...label("G1 Z-#depth F100.")], Array(3).fill("O2000.nc:4"));
	assert.deepEqual([...label("G0 Z50.")], Array(3).fill("L5"));
	assert.match(run('makeToolChangeHoverHtml(data.rows.concat(data.positionEvents).find(row => row.external && /T2/.test(row.sourceLine)))'), />O2000\.nc:5 </);
	assert.equal(run('getDisplayedVisionLineNumber(data.rows.find(row => row.external))'), 6, "still a number, the call's");
	run('lineDataSelect.value = "trace"');
	assert.match(label("G1 Z-#depth F100.")[0], /^L\d+$/, "a line of the decomposed program");
});

test("values set for a called file's macros reach its moves, and stay while it is away", async () => {
	const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nM30`, "O2000.nc": "O2000\nG1 Z-#500 F100.\nM99" });
	const main = read(at("MAIN.nc"));
	const { options } = await openVision(main);
	const depth = () => visionData().rows.filter(row => row.type === "motion").at(-1).end.z;
	await visionPanel().receive({ type: "saveMacroInputs", macroInputs: { "#500": 2 }, overrideProgramInitialValues: false, options });
	assert.equal(depth(), -2);
	fs.renameSync(at("O2000.nc"), at("away.txt"));
	await openVision(main);
	assert.deepEqual(visionData().macroVariables, []);
	fs.renameSync(at("away.txt"), at("O2000.nc"));
	await openVision(main);
	assert.equal(depth(), -2);
});

test("Vision opens a called file whatever its language, and follows its caret in any capitals", async () => {
	const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nM30`, "O2000.nc": "O2000\nG1 X10. F100.\nM99" });
	const main = read(at("MAIN.nc"));
	const { rows } = await openVision(main);
	const { external } = rows.find(row => row.external);
	const { openTextDocument, showTextDocument } = vscode.workspace.openTextDocument ? { ...vscode.workspace, ...vscode.window } : {};
	const shown = [];
	const plain = read(at("O2000.nc"), { languageId: "plaintext" });
	vscode.workspace.openTextDocument = async () => plain;
	vscode.window.showTextDocument = async (document, ...rest) => { const editor = await showTextDocument(document, ...rest); editor.revealRange = () => {}; shown.push(editor); return editor; };
	try {
		await visionPanel().receive({ type: "openVisionMove", lineNumber: 3, externalUri: external.uri, externalLine: external.lineNumber });
		assert.deepEqual(shown.map(editor => [editor.document === plain, editor.selection.active.line]), [[true, 1]]);
	} finally {
		Object.assign(vscode.workspace, { openTextDocument });
		Object.assign(vscode.window, { showTextDocument });
	}
	if (process.platform !== "win32") return;
	const other = read(at("O2000.nc"));
	other.uri = vscode.Uri.file(at("O2000.nc").toUpperCase());
	assert.notEqual(other.uri.toString(), external.uri);
	await host.showEditor(main, 0);
	await host.showEditor(other, 1);
	const sent = visionPanel().posted.filter(message => message.type === "linkTarget").at(-1);
	assert.deepEqual([sent.target.uri, sent.target.start], [external.uri, 1]);
	await visionPanel().receive({ type: "getChosenLines" });
	await host.fire("changeDocument", { document: other, contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), text: "" }] });
	assert.equal(visionPanel().posted.filter(message => message.type === "linkTarget").at(-1).stale, true, "its edits are noticed too");
});

test("Isolate on a call in a called file shows the moves made in the third file", async () => {
	const at = put({
		"MAIN.nc": `${HEAD}M98 P2000\nG0 X60.\nM30`,
		"O2000.nc": "O2000\nN10 G1 X10. F100.\nN20 M98 P2100\nN30 G1 X30.\nM99",
		"O2100.nc": "O2100\nG1 Y40.\nG1 Y50.\nM99"
	});
	const main = read(at("MAIN.nc"));
	const { options } = await openVision(main);
	await host.showEditor(read(at("O2000.nc")), 2);
	await visionPanel().receive({ type: "getChosenLines" });
	const { lines } = visionPanel().posted.filter(message => message.type === "chosenLines").at(-1);
	assert.equal(lines.name, "N20");
	const visible = html => {
		const page = runVision(html).context;
		page.chosen = lines;
		return { page, moves: [...vm.runInContext("data.rows.filter(row => row.type === 'motion' && isRowOnLines(row, chosen)).map(row => row.sourceLine)", page)] };
	};
	assert.deepEqual(visible(visionPanel().webview.html).moves, ["G1 Y40.", "G1 Y50."]);
	await host.showEditor(main, 0);
	await visionPanel().receive({ type: "startVisionPlayback", options });
	const { page } = visible(visionPanel().webview.html);
	assert.deepEqual([...vm.runInContext("lineFilter = chosen; getPlaybackSteps().map(step => playback.entries[step.entry].sourceLine)", page)], ["G1 Y40.", "G1 Y50."]);
	assert.match(vm.runInContext("playback.cursor = playback.entries.findIndex(entry => entry.external); updatePlaybackPanel(); playbackContext.innerHTML", page), /title="Open O2000\.nc, line 1"/);
	await visionPanel().receive({ type: "stopVisionPlayback", options });
});

test("Chronoblade names a called file's lines, and groups by them", async () => {
	const main = read(put({ "MAIN.nc": `${HEAD}M98 P2000 L2\nM98 P2100\nM30`, "O2000.nc": "O2000\nN10 G1 X10. F100.\nM99", "O2100.nc": "O2100\nG4 P100\nN10 G1 X20. F100.\nM99" })("MAIN.nc"));
	await host.showEditor(main, 0);
	await vscode.commands.executeCommand("kaijuNC.chronoblade");
	await traced(main);
	const { html } = panels[Object.keys(panels).find(name => /chronoblade/i.test(name))].webview;
	const page = vm.createContext({ chronobladeData: { lineData: "source" } });
	const source = html.slice(html.indexOf("function groupRepeatedLabelSections"));
	for (const name of ["groupRepeatedLabelSections", "renderVirtualLineCell", "formatVirtualLine", "escapeHtml", "escapeAttribute"]) {
		const start = html.indexOf(`function ${name}(`);
		vm.runInContext(html.slice(start, html.indexOf("\n\t\t}\n", start) + 4).replace(/^(function escapeAttribute.*\}).*[\s\S]*/, "$1"), page);
	}
	assert.ok(source.length);
	const { rows } = JSON.parse(/id="chronoblade-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
	const labels = rows.filter(row => row.type === "label");
	assert.deepEqual(labels.map(row => page.formatVirtualLine(row)), ["O2000.nc:2", "O2000.nc:2", "O2100.nc:3"]);
	assert.match(page.renderVirtualLineCell(labels[2]), /title="O2100\.nc:3"><span class="line-file">O2100\.nc<\/span>:3</);
	assert.equal(page.renderVirtualLineCell({ type: "label", lineNumber: 7 }), '<td class="line-cell">S007</td>');
	const groups = page.groupRepeatedLabelSections(labels.map((row, sectionId) => ({ label: { row, sectionId }, rows: [] })));
	assert.deepEqual([...groups].map(group => group.repeatCount || 1), [2, 1], "N10 of another file isn't the same block");
});

test("Decomposition and Trace name the called line a note or an assumed macro is about", async () => {
	const sub = "O2000\nG1 X5. F100.\nIF[#500 GT 1.] GOTO 5\nG1 Z-#501\n#502=2.\nWHILE[#502 GT 0] DO1\n#502=#502-2.\nEND1\nN5 M99";
	const at = put({ "MAIN.nc": `${HEAD}M98 P2000\nM30`, "part (2).nc": sub });
	const main = read(at("MAIN.nc"));
	const { text } = await decomposeDocument(main, { promptForUnknownMacros: false });
	const inline = (await decomposeDocument(makeDocument(`${HEAD}M98 P2000\nM30\n${sub}`), { promptForUnknownMacros: false })).text;
	const notes = output => output.split("\n").filter(line => /^\(\/|^\( (?:Line|part)/.test(line));
	const place = line => line.replace(/\bL(\d+)/g, (all, number) => number > 5 ? `part [2].nc L${number - 5}` : all).replace(/Line (\d+)/, (all, number) => number > 5 ? `part [2].nc, line ${number - 5}` : all).replace("return to part [2].nc ", "return to ");
	assert.deepEqual(notes(text), notes(inline).map(place));
	assert.ok(notes(text).some(line => line.startsWith("(/comparison part [2].nc L3: #500")));
	assert.ok(notes(text).some(line => line === "( part [2].nc, line 3: Assumed 0 for #500 while building trace line data. )"), notes(text).join("\n"));

	const asked = [];
	const { showInputBox } = vscode.window;
	vscode.window.showInputBox = async ({ prompt }) => { asked.push(prompt); return "1"; };
	try { await decomposeDocument(main, { promptForUnknownMacros: true }); } finally { vscode.window.showInputBox = showInputBox; }
	assert.deepEqual(asked, ["part [2].nc, line 3: enter a numeric value for #500", "part [2].nc, line 4: enter a numeric value for #501"]);
	assert.match(makeTraceTooltip(trace.buildExecutionTrace(main, DETAIL)), /#500: L4 \(part \(2\)\.nc L3\)/);
});
