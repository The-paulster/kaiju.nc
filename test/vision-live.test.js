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
	for (const item of host.context.subscriptions) item?.dispose?.();
});
