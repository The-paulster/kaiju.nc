// Behavioral tests for Trace status bar states/tooltips, MetaHumanFormat edge
// cases, KAIJU Codex command, KAIJU Alias command flows, and Call navigation.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, configurationValues, makeDocument } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const { registerKaijuTraceStatusBar, makeTraceTooltip } = require("../src/kaijuTrace/statusBar");
const {
	getHumanFormatOptions,
	formatHumanNumber,
	formatHumanPosition,
	formatHumanTime,
	formatSignedHumanNumber
} = require("../src/MetaHumanFormat");
const { registerKaijuCodex } = require("../src/kaijuCodex");
const { registerKaijuAlias } = require("../src/kaijuAlias");
const { registerKaijuSenseCalls, provideCallDefinition } = require("../src/kaijuSense/calls");
const trace = require("../src/MetaExecutionTrace");

test("Trace status bar shows every trace health state, Markdown tooltips, and long loop elision", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	const origMarkdown = vscode.MarkdownString;
	vscode.MarkdownString = class MarkdownString {
		constructor() { this.value = ""; }
		appendText(text) { this.value += text; }
		appendMarkdown(text) { this.value += text; }
	};

	try {
		configurationValues.set("kaijuNC.trace.debounceMs", 20);
		trace.registerExecutionTrace({ subscriptions });
		registerKaijuTraceStatusBar({ subscriptions });
		const item = host.statusBarItems.at(-1);
		const waitReady = async doc => {
			await host.waitFor(() => {
				const current = trace.getExecutionTrace(doc);
				return current && current.status !== "running";
			}, `trace for ${doc.uri.toString()}`);
		};

		// Non-gcode editor hides the Trace status bar item.
		const plain = host.makeTextDocument("notes", "notes.txt");
		plain.languageId = "plaintext";
		await host.showEditor(plain, 0);
		assert.equal(item.visible, false);

		// 1. Assumed zero macro shows warning colour and italicized tip in Markdown tooltip.
		const assumedDoc = host.makeTextDocument("#181=#180+1\nG0 X#181\nM30", "sb-assumed.nc");
		await host.showEditor(assumedDoc, 0);
		await waitReady(assumedDoc);
		assert.match(item.text, /1 assumed zero/);
		assert.equal(item.color, "#DCDCAA");
		assert.match(item.tooltip.value, /\*Tip: To set an assumed default/);

		// 2. Repeating loop formats bold **Loop:** in Markdown tooltip.
		const loopDoc = host.makeTextDocument("N10 G0 X0.\nGOTO 10\nM30", "sb-loop.nc");
		await host.showEditor(loopDoc, 0);
		await waitReady(loopDoc);
		assert.equal(item.text, "KAIJU Trace: repeating");
		assert.equal(item.color, "#ff8800");
		assert.match(item.tooltip.value, /\*\*Loop:\*\* `L1 ↓ L2 → L1 ↻`/);

		// 3. Alarm (#3000) shows alarm label.
		const alarmDoc = host.makeTextDocument("#3000=1 (TOOL BROKEN)\nM30", "sb-alarm.nc");
		await host.showEditor(alarmDoc, 0);
		await waitReady(alarmDoc);
		assert.equal(item.text, "KAIJU Trace: alarm");

		// 4. Step cap shows step cap label.
		configurationValues.set("kaijuNC.trace.maxExecutionSteps", 10);
		const capDoc = host.makeTextDocument("#1=0\nWHILE [#1 LT 100] DO1\n#1=#1+1\nEND1\nM30", "sb-cap.nc");
		await host.showEditor(capDoc, 0);
		await waitReady(capDoc);
		assert.equal(item.text, "KAIJU Trace: step cap");
		configurationValues.delete("kaijuNC.trace.maxExecutionSteps");

		// 5. Skipped macro call shows "ready, calls skipped".
		const skippedDoc = host.makeTextDocument("G65 P9999 A1.\nM30", "sb-skipped.nc");
		await host.showEditor(skippedDoc, 0);
		await waitReady(skippedDoc);
		assert.equal(item.text, "KAIJU Trace: ready, calls skipped");

		// A finished run says how many problems it went past, and the tooltip lists them.
		const pastDoc = host.makeTextDocument("#1=5\nIF[BIN[#1] EQ 5]GOTO 20\nG0 X1.\nN20 M30", "sb-past.nc");
		await host.showEditor(pastDoc, 0);
		await waitReady(pastDoc);
		assert.equal(item.text, "KAIJU Trace: ready, 1 problem");
		assert.equal(item.color, "#DCDCAA");
		assert.match(item.tooltip, /\nTrace problems:\nLine 2: Couldn't evaluate the condition/);
		const mixedDoc = host.makeTextDocument("G65 P9999 A1.\nG67\nM30", "sb-mixed.nc");
		await host.showEditor(mixedDoc, 0);
		await waitReady(mixedDoc);
		assert.equal(item.text, "KAIJU Trace: ready, 2 problems");

		// 6. Problem stop (blocked GOTO) shows "problem" label.
		const problemDoc = host.makeTextDocument("GOTO 999\nM30", "sb-problem.nc");
		await host.showEditor(problemDoc, 0);
		await waitReady(problemDoc);
		assert.equal(item.text, "KAIJU Trace: problem");

		// 7. Long loop (> 4 jumps) elides middle jumps with "…".
		const longLoopTooltip = makeTraceTooltip({
			steps: 50,
			assumptions: new Map(),
			assumedEmpty: new Set(),
			problems: [],
			stop: {
				line: 10,
				message: "repeating loop",
				loop: {
					top: 0,
					back: 10,
					jumps: [
						{ from: 1, to: 2 },
						{ from: 3, to: 4 },
						{ from: 5, to: 6 },
						{ from: 7, to: 8 },
						{ from: 9, to: 0 }
					]
				}
			}
		});
		assert.match(longLoopTooltip, /Loop: L1 ↓ L2 → L3 … L10 → L1 ↻/);
	} finally {
		vscode.MarkdownString = origMarkdown;
		for (const item of subscriptions) item.dispose();
		configurationValues.clear();
	}
});

test("MetaHumanFormat formats zero-decimal, signed, position, minute-scale time, and unknown values", () => {
	configurationValues.clear();
	configurationValues.set("kaijuNC.display.minimumDecimalPlaces", "bad");
	configurationValues.set("kaijuNC.display.maximumDecimalPlaces", 20);
	assert.deepEqual(getHumanFormatOptions(makeDocument("")), { minimumDecimalPlaces: 0, maximumDecimalPlaces: 9 });
	configurationValues.clear();

	assert.equal(formatHumanNumber(NaN), "unknown");
	assert.equal(formatHumanNumber(12, { minimumDecimalPlaces: 0, maximumDecimalPlaces: 0 }), "12.");
	assert.equal(formatHumanNumber(12, { minimumDecimalPlaces: 0, maximumDecimalPlaces: 3 }), "12.");
	assert.equal(formatHumanNumber(12.5, { minimumDecimalPlaces: 0, maximumDecimalPlaces: 3 }), "12.5");
	assert.equal(formatHumanNumber(12.5, { minimumDecimalPlaces: 3, maximumDecimalPlaces: 3 }), "12.500");

	assert.equal(formatHumanPosition({ x: 10, y: NaN, z: -2.5, c: 90 }, { minimumDecimalPlaces: 1, maximumDecimalPlaces: 3 }), "X10.0 Z-2.5 C90.0");

	assert.equal(formatSignedHumanNumber(NaN), "unknown");
	assert.equal(formatSignedHumanNumber(5, { minimumDecimalPlaces: 2, maximumDecimalPlaces: 2 }), "+5.00");
	assert.equal(formatSignedHumanNumber(-5, { minimumDecimalPlaces: 2, maximumDecimalPlaces: 2 }), "-5.00");
	assert.equal(formatSignedHumanNumber(0, { minimumDecimalPlaces: 2, maximumDecimalPlaces: 2 }), "0.00");

	assert.equal(formatHumanTime(NaN), "unknown");
	assert.equal(formatHumanTime(12.345), "12.35 s");
	assert.equal(formatHumanTime(125.4), "2 min 5.4 s");
});

test("KAIJU Codex opens requested topics, falls back to README, and reports open errors", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	const opened = [];
	let shouldFail = false;
	vscode.workspace.openTextDocument = async uri => {
		if (shouldFail) throw new Error("missing");
		opened.push(uri.toString());
		return {};
	};

	try {
		registerKaijuCodex({ subscriptions, extensionUri: host.makeUri("file:///ext") });
		await vscode.commands.executeCommand("kaijuNC.codex", "vision");
		await vscode.commands.executeCommand("kaijuNC.codex", "unknown-topic");
		assert.equal(opened[0], "file:///ext/codex/vision.md");
		assert.equal(opened[1], "file:///ext/codex/README.md");
		assert.equal(host.executed.filter(item => item.id === "markdown.showPreviewToSide").length, 2);

		shouldFail = true;
		host.messages.length = 0;
		await vscode.commands.executeCommand("kaijuNC.codex", "alerts");
		assert.match(host.messages.at(-1).message, /could not open alerts\.md/);
	} finally {
		for (const item of subscriptions) item.dispose();
	}
});

test("KAIJU Alias command warns on non-gcode, empty headers, conflicts, and toggles aliases", async () => {
	const host = installFakeHost();
	const subscriptions = [];
	registerKaijuAlias({ subscriptions });

	try {
		// Non-G-code editor warns.
		const plain = host.makeTextDocument("hi", "a.txt");
		plain.languageId = "plaintext";
		await host.showEditor(plain, 0);
		host.messages.length = 0;
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.match(host.messages.at(-1).message, /Open a G-code document/);

		// No macros before first G/M block.
		await host.showEditor(host.makeTextDocument("G0 X0.\n#100=1.\nM30", "no-header.nc"), 0);
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.match(host.messages.at(-1).message, /No macro variables found/);

		// Macros present, no alias comments.
		await host.showEditor(host.makeTextDocument("#100=1.\nG0 X#100\nM30", "no-comments.nc"), 0);
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.match(host.messages.at(-1).message, /No alias comments found/);

		// Only conflicting alias comments warns and stops.
		await host.showEditor(host.makeTextDocument("#100=1. (Width)\n#101=2. (Width)\nG0 X#100\nM30", "conflict.nc"), 0);
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.match(host.messages.at(-1).message, /share #width/);

		// Valid alias comments toggle numbers to aliases.
		const doc = host.makeTextDocument("#100=1. (Width)\nG0 X#100\nM30", "valid-alias.nc");
		const editor = await host.showEditor(doc, 0);
		await vscode.commands.executeCommand("kaijuNC.aliasMacros");
		assert.equal(editor.edits.length, 1);
		assert.match(editor.edits[0].newText, /G0 X#width/);
		assert.match(host.messages.at(-1).message, /Toggled numbers to aliases/);
	} finally {
		for (const item of subscriptions) item.dispose();
	}
});

test("KAIJU Sense call navigation returns target locations for local subprogram calls", () => {
	const host = installFakeHost();
	const subscriptions = [];
	registerKaijuSenseCalls({ subscriptions });
	try {
		const doc = host.makeTextDocument("G0 X0.\nM98 P1000\nM30\nO1000\nG1 X10.\nM99", "call-nav.nc");
		const hit = provideCallDefinition(doc, new host.Position(1, 5));
		assert.equal(hit.length, 1);
		assert.equal(hit[0].targetUri.toString(), doc.uri.toString());
		assert.equal(hit[0].targetRange.start.line, 3);
		assert.equal(provideCallDefinition(doc, new host.Position(0, 1)), undefined);
	} finally {
		for (const item of subscriptions) item.dispose();
	}
});
