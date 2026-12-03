// Sense tooltips: what VS Code will render, what they say, and their colours.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const { createHoverCard, getContrast, getHoverStyle, makeReadable } = require("../src/kaijuSense/hoverCard");
const packageJson = require("../package.json");
const { Position } = host;

test.before(() => host.activate());
test.beforeEach(() => {
	configurationValues.clear();
	vscode.window.activeColorTheme = { kind: 2 };
	vscode.ColorThemeKind = { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 };
});

let documents = 0;
async function open(source, mode = "mill", line = 0) {
	const document = host.makeTextDocument(source, `tooltips-${documents++}.nc`);
	await machine.setMachineMode(document, mode);
	await host.showEditor(document, line);
	const trace = require("../src/MetaExecutionTrace");
	trace.scheduleExecutionTrace(document);
	await host.waitFor(() => { const state = trace.getExecutionTrace(document); return state && state.status !== "running"; }, "trace");
	return document;
}

async function hoverAt(document, line, text) {
	const character = document.lineAt(line).text.indexOf(text) + 1;
	for (const provider of host.registered.hoverProviders) {
		const hover = await provider.provideHover(document, new Position(line, character));
		if (hover) return hover.contents[0];
	}
	throw new Error(`no hover on ${text}`);
}

const readable = md => md.value.replace(/<\/td>/g, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
	.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/\s+/g, " ").trim();

// As in VS Code's markdownRenderer.ts. A span whose style doesn't match loses it.
const ALLOWED_STYLE = /^(color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(background-color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(border-radius:[0-9]+px;)?$/;
const ALLOWED_CLASS = /^codicon codicon-[a-z-]+$/;
const ALLOWED_TAGS = new Set(["table", "tr", "td", "span", "b", "small", "samp", "hr"]);
const ALLOWED_ATTRIBUTES = new Set(["align", "colspan", "width", "style", "class"]);

function assertRenders(md) {
	assert.equal(md.supportHtml, true);
	assert.ok(!md.isTrusted, "tooltips run no commands");
	const open = [];
	for (const [, close, tag, attributes] of md.value.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>/g)) {
		assert.ok(ALLOWED_TAGS.has(tag), `<${tag}>`);
		if (close) { assert.equal(open.pop(), tag, "tags nest"); continue; }
		if (tag !== "hr") open.push(tag);
		for (const [, name, value] of attributes.matchAll(/([a-z-]+)="([^"]*)"/g)) {
			assert.ok(ALLOWED_ATTRIBUTES.has(name), `${tag} ${name}`);
			if (name === "style") assert.ok(tag === "span" && ALLOWED_STYLE.test(value), `${tag} style ${value}`);
			if (name === "class") assert.ok(tag === "span" && ALLOWED_CLASS.test(value), `${tag} class ${value}`);
		}
	}
	assert.deepEqual(open, [], "every tag is closed");
	// Blank lines outside a code block would end the HTML; a block needs them.
	const fences = md.value.split(/^(`{3,})(?:gcode\n[^\n]*\n\1$)/m).length;
	assert.equal((md.value.match(/\n\n`{3,}gcode\n/g) || []).length * 2 + 1, fences, "each code block is complete and set off by blank lines");
}

const MILL = `(#100 = STEP OVER [mm])
#100 = 5.
#110 = 0 (PASS)
G21 G17 G90 G94 G54
S2000 M03
G00 X0. Y0. Z5.
G01 X10. Y5. F240.
G03 X20. Y15. I0. J10.
WHILE [#110 LT 12] DO1
#110 = #110 + 1
G01 X[#100*#110]
END1
IF [#110 GT 3] GOTO 300
GOTO 300
N300 (DONE)
G00 Z5.
G03 X100. Y100. R2.
G53 G00 Z0.
M30`;
const lineOf = (document, text) => Array.from({ length: document.lineCount }, (_, line) => line).find(line => document.lineAt(line).text.includes(text));

test("every tooltip uses only what VS Code renders, in colour and without", async () => {
	for (const colored of [true, false]) {
		configurationValues.set("kaijuNC.sense.syntaxColoredHoverValues", colored);
		const document = await open(MILL, "mill", 14);
		const targets = [["G00 X0", "G00"], ["G01 X10", "G01"], ["G03 X20", "G03"], ["G03 X100", "G03"], ["G53 G00", "G00"], ["G01 X[", "G01"], ["G01 X[", "#110"], ["G01 X[", "#100"], ["IF [#110", "GOTO"], ["N300", "N300"]];
		for (const [line, text] of targets) assertRenders(await hoverAt(document, lineOf(document, line), text));
		const modal = host.statusBarItems.find(item => item.visible && item.tooltip && /Modal state/.test(item.tooltip.value));
		assertRenders(modal.tooltip);
		const { buildSelectionHighlightDecorations } = require("../src/kaijuSense/nLabels");
		for (const line of [14, 13]) {
			const found = buildSelectionHighlightDecorations(document, [{ start: { line }, end: { line } }]);
			for (const decoration of [...found.incomingReferences, ...found.targetLabels]) assertRenders(decoration.hoverMessage);
		}
	}
});

test("a move lists each axis's start, end and change, then its numbers", async () => {
	const document = await open(MILL);
	assert.equal(readable(await hoverAt(document, 6, "G01")),
		"G1 Linear feed KAIJU Sense Start End Change X 0.000 10.000 +10.000 Y 0.000 5.000 +5.000 Z 5.000 5.000 0.000 "
		+ "Path length 11.180 Time 2.80 s Angle from X 26.565° Feed F240.000 per min Spindle G97 S2000");
	const arc = readable(await hoverAt(document, 7, "G03"));
	assert.match(arc, /^G3 Arc counter-clockwise · XY plane/);
	assert.match(arc, /Radius R10\.000 Sweep 90\.000° Center X10\.000 Y15\.000 Z5\.000/);
	assert.doesNotMatch(arc, /Circle length/, "a flat arc's path is its circle length");
	assert.match(readable(await hoverAt(document, lineOf(document, "G01 X["), "G01")), /Occurrence 1 of 12/);
	assert.match(readable(await hoverAt(document, lineOf(document, "G53"), "G00")), /Start G54 End G53 Change/);
});

test("a rapid has no feed, and an axis the program never set isn't listed", async () => {
	const mill = await open(MILL);
	assert.doesNotMatch(readable(await hoverAt(mill, lineOf(mill, "G00 Z5."), "G00")), /Feed/);
	const lathe = await open("G21 G18 G40 G99\nG50 S2500\nG96 S180 M03\nG00 X60. Z5.\nG01 X40. Z-10. F0.25\nM30", "latheDiameter");
	const move = readable(await hoverAt(lathe, 4, "G01"));
	assert.match(move, /X 60\.000 40\.000 -20\.000 Z 5\.000 -10\.000 -15\.000 Path/);
	assert.match(move, /RPM used S955 to S1432 Spindle G96 S180 limit G50 S2500$/);
	const first = readable(await hoverAt(lathe, 3, "G00"));
	assert.match(first, /X unknown 60\.000/);
});

test("a helix adds its circle length, and a C move shows C", async () => {
	const helix = await open("G21 G17 G90 G94\nG00 X0. Y0. Z0.\nG03 X10. Y10. Z-25. I0. J10. F300.\nM30");
	assert.match(readable(await hoverAt(helix, 2, "G03")), /Circle length 15\.708 Path length 29\.5/);
	const rotary = await open("G21 G18 G40 G98\nG00 X20. Z0. C0.\nG01 C90. F360.\nM30", "latheDiameter");
	assert.match(readable(await hoverAt(rotary, 2, "G01")), /C 0\.000 90\.000 \+90\.000/);
	assert.doesNotMatch(readable(await hoverAt(rotary, 1, "G00")), / C /);
});

test("warnings come before the positions", async () => {
	const document = await open(MILL);
	const text = readable(await hoverAt(document, lineOf(document, "G03 X100"), "G03"));
	assert.ok(text.indexOf("can't be drawn as programmed") > 0 && text.indexOf("can't be drawn") < text.indexOf("Start"), text);
	assert.equal(text.match(/drawn as programmed|chord distance/g).length, 1, "the reason is given once");
});

test("a macro shows its name, and how its values changed", async () => {
	const document = await open(MILL);
	const counter = await hoverAt(document, lineOf(document, "G01 X["), "#110");
	assert.match(readable(counter), /^#110 PASS KAIJU Sense Trace occurrences 12 1 2 3 4 5 … 8 9 10 11 12 Source Line 3/);
	assert.equal((counter.value.match(/charts-green/g) || []).length, 8, "the first of each run has nothing to compare with");
	assert.match(readable(await hoverAt(document, lineOf(document, "G01 X["), "#100")), /^#100 STEP OVER/);
	const unknown = await open("G00 X#999\nM30");
	assert.match(readable(await hoverAt(unknown, 0, "#999")), /^#999 KAIJU Sense No definition found/);
});

test("label references have a row each, with the program's own text", async () => {
	const document = await open(MILL);
	const label = await hoverAt(document, lineOf(document, "N300"), "N300");
	assert.match(readable(label), /^N300 Label references 2 GOTOs jump here/);
	assert.equal(label.value.match(/<tr>/g).length, 3, "the header and two references");
	assert.match(label.value, /L13[\s\S]*\n\n```gcode\nIF \[#110 GT 3\] GOTO 300\n```\n\n[\s\S]*L14[\s\S]*\n\n```gcode\nGOTO 300\n```\n\n/);
	const jump = await hoverAt(document, lineOf(document, "IF [#110"), "GOTO");
	assert.match(readable(jump), /^IF GOTO Jumps to N300 L15 KAIJU Sense ```gcode N300 \(DONE\) ``` Ctrl\+Click to jump to N300\.$/);
});

test("the bottom bar's tooltip lists every code and its meaning", async () => {
	configurationValues.set("kaijuNC.sense.statusBarVerbose", false);
	configurationValues.set("kaijuNC.sense.modalNames", { G90: "<Absolute>" });
	await open(MILL, "mill", 6);
	const tooltip = readable(host.statusBarItems.find(item => item.visible && item.tooltip && /Modal state/.test(item.tooltip.value)).tooltip);
	assert.match(tooltip, /^Modal state at the cursor, line 7 KAIJU Sense/);
	for (const entry of ["G01 Linear", "G90 <Absolute>", "G94 Feed/min", "M03 Spindle CW"]) assert.ok(tooltip.includes(entry), `${entry}: ${tooltip}`);
});

test("program text can't add HTML, icons or a code block to a tooltip", async () => {
	const document = await open("#500 = 1. (A <img src=x> $[flame] & ```)\nG00 X#500\nM30");
	const md = await hoverAt(document, 1, "#500");
	const outsideCode = md.value.replace(/^(`{3,})gcode\n[^\n]*\n\1$/gm, "");
	assert.doesNotMatch(outsideCode, /<img|\$|```/);
	assert.match(readable({ value: outsideCode }), /^#500 A <img src=x> \$ KAIJU Sense/, "the name, without its [note]");
	assert.match(md.value, /\n\n````gcode\n#500 = 1\. \(A <img src=x> \$\[flame\] & ```\)\n````\n\n/, "a longer fence holds the source");
	const card = createHoverCard(getHoverStyle(true));
	assert.equal(card.number("<$>"), "<samp>&#60;&#36;&#62;</samp>");
});

test("colours are the editor's, including customised ones", async () => {
	const colorOf = key => getHoverStyle(true).getColor(key);
	assert.equal(colorOf("z"), "#4a90e2");
	assert.equal(colorOf("rapid"), "#ff8800");
	configurationValues.set("editor.tokenColorCustomizations", { textMateRules: [
		{ scope: ["support.axis.z.gcode", "other"], settings: { foreground: "#0FF" } },
		{ scope: "a, support.axis.y.gcode", settings: { foreground: "#12EE34cc" } },
		{ scope: "support.axis.x.gcode", settings: { foreground: "red" } }
	] });
	assert.equal(colorOf("z"), "#00ffff");
	assert.equal(colorOf("y"), "#12ee34");
	assert.equal(colorOf("x"), makeReadable("#d65d5d", "#202020"), "a colour that isn't hex leaves the default");
	assert.equal(getHoverStyle(false).getColor("z"), undefined);
	assert.equal(getHoverStyle(false).getColor("#ff8800"), undefined);
});

test("every colour stays readable on dark and light themes", () => {
	const rules = packageJson.contributes.configurationDefaults["editor.tokenColorCustomizations"].textMateRules;
	for (const [kind, background] of [[1, "#f8f8f8"], [2, "#202020"], [3, "#202020"], [4, "#f8f8f8"]]) {
		vscode.window.activeColorTheme = { kind };
		const { getColor } = getHoverStyle(true);
		for (const key of ["rapid", "cut", "gcode", "mcode", "logic", "macro", "label", "x", "y", "z", "c", "feed", "spindle", "radius"]) {
			assert.ok(getContrast(getColor(key), background) >= 4.5, `${key} on ${background}: ${getColor(key)}`);
		}
		for (const { settings } of rules) assert.ok(getContrast(getColor(settings.foreground), background) >= 4.5, settings.foreground);
	}
});
