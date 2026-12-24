// Vision's Live switch. Its own file: the Vision panel is module state.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const host = installFakeHost();

test("turning Vision's Live on refreshes the panel without waiting for an edit", async () => {
	const trace = require("../src/MetaExecutionTrace");
	let receive, html = "";
	vscode.window.createWebviewPanel = () => ({ webview: { get html() { return html; }, set html(value) { html = value; }, onDidReceiveMessage: handler => { receive = handler; }, postMessage: async () => true }, onDidDispose() {}, reveal() {} });
	await host.activate();
	const document = host.makeTextDocument("G0 X0\nG1 X10. F100.\nM30", "vision-live.nc");
	await host.showEditor(document);
	await vscode.commands.executeCommand("kaijuNC.vision");
	trace.scheduleExecutionTrace(document);
	for (let tries = 0; tries < 400 && (!trace.getExecutionTrace(document) || trace.getExecutionTrace(document).status === "running"); tries++) {
		await new Promise(resolve => setTimeout(resolve, 10));
	}
	assert.notEqual(trace.getExecutionTrace(document).status, "running");
	html = "";
	await receive({ type: "setVisionLive", options: { live: false } });
	assert.equal(html, "", "turning Live off does not redraw");
	await receive({ type: "setVisionLive", options: { live: true } });
	assert.match(html, /KAIJU Vision/, "turning Live on redraws from the current program");

	// The loop only ends with the #101 applied in Vision, so the program's own Trace can't read it.
	const loop = host.makeTextDocument("#100=0\nWHILE [#100 LT 5] DO1\nG1 X#100 F100.\n#100=#100+#101\nEND1\nM30", "vision-live-macro.nc");
	await host.showEditor(loop);
	await vscode.commands.executeCommand("kaijuNC.vision");
	const settle = async () => {
		trace.scheduleExecutionTrace(loop);
		for (let tries = 0; tries < 400 && (!trace.getExecutionTrace(loop) || trace.getExecutionTrace(loop).status === "running"); tries++) await new Promise(resolve => setTimeout(resolve, 10));
		return trace.getExecutionTrace(loop).status;
	};
	assert.ok(!["ready", "assumed"].includes(await settle()), "unusable without a value");
	html = "";
	await receive({ type: "setVisionLive", options: { live: true, analysisMode: "trace" } });
	assert.equal(html, "", "the last picture stays");
	await receive({ type: "saveMacroInputs", macroInputs: { "#101": 1 }, overrideProgramInitialValues: true, options: { live: true, analysisMode: "trace" } });
	html = "";
	await receive({ type: "setVisionLive", options: { live: true, analysisMode: "trace" } });
	assert.match(html, /KAIJU Vision/, "with the value applied, Live draws the program");
	await receive({ type: "saveMacroInputs", macroInputs: { "#101": 0 }, overrideProgramInitialValues: true, options: { live: true, analysisMode: "trace" } });
	html = "";
	await receive({ type: "setVisionLive", options: { live: true, analysisMode: "trace" } });
	assert.equal(html, "", "a value that doesn't help keeps the last picture");
	for (const item of host.context.subscriptions) item?.dispose?.();
});
