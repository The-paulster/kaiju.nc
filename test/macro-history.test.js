const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const { selectOccurrence } = require("../src/kaijuSense/occurrence");

const host = installFakeHost();
const {
	registerKaijuSenseMacroHistory,
	buildMacroHistoryPayload,
	makeMacroStateCheckpoints,
	restoreMacroState,
	renderMacroHistoryHtml
} = require("../src/kaijuSense/macroHistory");

test("Macro History retains every loop occurrence and restores its full state", () => {
	const document = makeDocument(`(#1 counter {0})
#1=0
WHILE [#1 LT 3] DO1
#1=[#1+1]
END1
M30`);
	const payload = buildMacroHistoryPayload(document, 3);
	const occurrences = payload.entries.filter(entry => entry.lineNumber === 3);
	assert.equal(occurrences.length, 3);
	assert.deepEqual(occurrences[0].macroReads, ["#1"]);
	const checkpoints = makeMacroStateCheckpoints(payload.entries, payload.initialMacroValues, 2);
	assert.equal(restoreMacroState(payload.entries, payload.initialMacroValues, checkpoints, payload.entries.indexOf(occurrences[0]), 2).get("#1"), 1);
	assert.equal(restoreMacroState(payload.entries, payload.initialMacroValues, checkpoints, payload.entries.indexOf(occurrences[2]), 2).get("#1"), 3);
});

test("Macro History webview exposes pinning and all-occurrence values", () => {
	const html = renderMacroHistoryHtml();
	assert.match(html, /setPinned/);
	assert.doesNotMatch(html, /<strong>Macro history<\/strong>/);
	assert.match(html, /class="toolbar"[\s\S]*?Occurrence[\s\S]*?id="pin"/);
	assert.match(html, /class="pin"/);
	assert.match(html, /id="occurrence"/);
	assert.match(html, /addEventListener\('wheel'/);
	assert.match(html, /Most recently read or assigned first/);
	assert.match(html, /accessCheckpointCache/);
	assert.doesNotMatch(html, /max-height: 300px/);
	assert.match(html, /id="horizontalScroll"/);
	assert.match(html, /connectHorizontalScroll/);
	assert.match(html, /scrollWidth > stateTable\.clientWidth \+ 1/);
	assert.match(html, /Pinned to L/);
	assert.match(html, /value-increased/);
	assert.match(html, /value-decreased/);
	assert.match(html, /value-increased code.*!important/);
	assert.match(html, /<th title="Most recently read or assigned first">Macro<\/th><th class="value-column" title="Green or red: [^"]*previous occurrence of this line">Value<\/th><th class="value-column" title="Change since the line executed just before this one">Change<\/th><th>Name<\/th>/);
	assert.doesNotMatch(html, /⚠/);
	assert.match(html, /across all occurrences/);
	assert.match(html, /Content-Security-Policy[^>]*default-src 'none'[^>]*script-src 'nonce-([A-Za-z0-9_-]+)'/);
	const nonce = html.match(/script-src 'nonce-([A-Za-z0-9_-]+)'/)[1];
	const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
	assert.ok(scripts.length > 0 && scripts.every(([, attributes]) => attributes.includes(`nonce="${nonce}"`)), "every script carries the page nonce");
	assert.notEqual(renderMacroHistoryHtml().match(/nonce-([A-Za-z0-9_-]+)/)[1], nonce, "each render gets a fresh nonce");
	new Function(scripts[0][2]);
});

const LOOP = "#1=0\nWHILE [#1 LT 3] DO1\n#1=[#1+1]\nEND1\nM30";

test("Macro Hunter follows an occurrence chosen in a tooltip, but not its own again", async () => {
	let provider;
	vscode.window.registerWebviewViewProvider = (id, value) => { provider = value; return { dispose() {} }; };
	registerKaijuSenseMacroHistory({ subscriptions: [] });
	const posted = [];
	let receive;
	const webview = { postMessage: message => posted.push(message), onDidReceiveMessage: handler => { receive = handler; } };
	provider.resolveWebviewView({ visible: true, webview, onDidChangeVisibility() {} });
	const document = host.makeTextDocument(LOOP, "hunter.nc");
	await host.showEditor(document, 2);
	await host.waitFor(() => posted.some(message => message.type === "state"), "state");
	posted.length = 0;
	selectOccurrence(document, 2, 1);
	assert.deepEqual(posted, [{ type: "occurrence", documentUri: document.uri.toString(), version: 1, lineNumber: 2, occurrence: 1 }]);
	posted.length = 0;
	receive({ type: "selectOccurrence", documentUri: document.uri.toString(), version: 1, lineNumber: 2, occurrence: 2 });
	assert.deepEqual(posted, []);
	provider.view.visible = false;
	selectOccurrence(document, 2, 0);
	assert.deepEqual(posted, []);
});

test("the Macro Hunter page shows a chosen occurrence of its line, keeping the open history", () => {
	const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(renderMacroHistoryHtml())[1];
	const element = () => ({ innerHTML: "", addEventListener(type, listener) { this[type] = listener; }, querySelector: element, querySelectorAll: () => [], style: {} });
	const elements = { toolbar: element(), content: element(), history: element() };
	const macroCell = { dataset: { macro: "#1" }, addEventListener(type, listener) { this[type] = listener; } };
	elements.content.querySelectorAll = () => [macroCell];
	const posted = [];
	let receive;
	vm.runInNewContext(script, {
		document: { getElementById: id => elements[id] },
		window: { addEventListener: (type, listener) => { receive = data => listener({ data }); } },
		requestAnimationFrame() {},
		acquireVsCodeApi: () => ({ postMessage: message => posted.push(message) })
	});
	const document = makeDocument(LOOP, { uri: "page.nc" });
	const choice = { type: "occurrence", documentUri: "page.nc", version: 1, lineNumber: 2, occurrence: 1 };
	const shown = () => Number(/value="(\d+)" selected/.exec(elements.toolbar.innerHTML)[1]);
	receive(choice);
	receive({ type: "state", documentUri: "page.nc", version: 1, selectedOccurrence: 0, ...buildMacroHistoryPayload(document, 2) });
	macroCell.click();
	assert.equal(shown(), 0);
	receive(choice);
	assert.equal(shown(), 1);
	assert.match(elements.content.innerHTML, /id="history"/);
	for (const other of [{ lineNumber: 1 }, { version: 2 }, { documentUri: "other.nc" }]) receive({ ...choice, occurrence: 2, ...other });
	assert.equal(shown(), 1);
	assert.deepEqual(posted, [], "nothing is sent back");
});

test("the Change column compares with the line executed just before", () => {
	const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(renderMacroHistoryHtml())[1];
	const element = () => ({ innerHTML: "", addEventListener() {}, querySelector: element, querySelectorAll: () => [], style: {} });
	const elements = { toolbar: element(), content: element() };
	let receive;
	vm.runInNewContext(script, {
		document: { getElementById: id => elements[id] },
		window: { addEventListener: (type, listener) => { receive = data => listener({ data }); } },
		requestAnimationFrame() {},
		acquireVsCodeApi: () => ({ postMessage() {} })
	});
	const changes = (source, lineNumber) => {
		receive({ type: "state", documentUri: "page.nc", version: 1, selectedOccurrence: 0, ...buildMacroHistoryPayload(makeDocument(source, { uri: "page.nc" }), lineNumber) });
		return Object.fromEntries([...elements.content.innerHTML.matchAll(/data-macro="(.*?)".*?<\/td><td.*?<\/td><td class="value-column"><code>(.*?)<\/code>/g)].map(match => [match[1], match[2]]));
	};
	const source = "#1=5\n#2=#1\n#1=#1-7.5\n#1=#1+0.1\nG0 X#1\nM30";
	assert.deepEqual(changes(source, 0), { "#1": "new" });
	assert.deepEqual(changes(source, 2), { "#1": "-7.5", "#2": "" });
	assert.deepEqual(changes(source, 3), { "#1": "+0.1", "#2": "" });
	assert.deepEqual(changes(source, 4), { "#1": "", "#2": "" }, "an earlier line made the change");
});
