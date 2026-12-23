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

const readable = md => md.value.replace(/<\/td>/g, " ").replace(/<br>/g, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
	.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/\uFE0E/g, "").replace(/\s+/g, " ").trim();

// As in VS Code's markdownRenderer.ts. A span whose style doesn't match loses it.
const ALLOWED_STYLE = /^(color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(background-color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(display:inline-block;)?(border-radius:[0-9]+px;)?$/;
const ALLOWED_CLASS = /^codicon codicon-[a-z-]+$/;
const ALLOWED_TAGS = new Set(["table", "tr", "td", "span", "b", "small", "samp", "hr", "br", "a"]);
const ALLOWED_ATTRIBUTES = new Set(["align", "colspan", "width", "style", "class", "href", "title"]);
const COMMANDS = ["kaijuNC.sense.selectOccurrence", "kaijuNC.sense.openMacroHunter", "kaijuNC.codex"];

// VS Code decodes a command's arguments twice.
const getLinks = md => [...md.value.matchAll(/<a href="command:([^?"]*)\?([^"]*)" title="([^"]*)">/g)]
	.map(([, command, query, title]) => ({ command, title, arguments: JSON.parse(decodeURIComponent(decodeURIComponent(query))) }));
const clickLink = (md, title) => {
	const link = getLinks(md).find(candidate => candidate.title.startsWith(title));
	assert.ok(link, title);
	return vscode.commands.executeCommand(link.command, ...link.arguments);
};

function assertRenders(md) {
	assert.equal(md.supportHtml, true);
	const commands = getLinks(md).map(link => link.command);
	assert.deepEqual(md.isTrusted, commands.length ? { enabledCommands: COMMANDS.filter(command => commands.includes(command)).sort((a, b) => commands.indexOf(a) - commands.indexOf(b)) } : undefined, "only its own commands");
	const open = [];
	for (const [, close, tag, attributes] of md.value.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>/g)) {
		assert.ok(ALLOWED_TAGS.has(tag), `<${tag}>`);
		if (close) { assert.equal(open.pop(), tag, "tags nest"); continue; }
		if (tag !== "hr" && tag !== "br") open.push(tag);
		for (const [, name, value] of attributes.matchAll(/([a-z-]+)="([^"]*)"/g)) {
			assert.ok(ALLOWED_ATTRIBUTES.has(name), `${tag} ${name}`);
			if (name === "style") assert.ok(tag === "span" && ALLOWED_STYLE.test(value), `${tag} style ${value}`);
			if (name === "href") assert.ok(tag === "a" && COMMANDS.some(command => value.startsWith(`command:${command}?%5B`)), value);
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
		assertRenders(await hoverAt(await open("G90 G81 X1. Z-5. R1.\nM30"), 0, "G81"));
		await host.showEditor(document, 14);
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
		+ "Path length 11.180 Time 2.80 s Angle ↗ 26.565° from X 63.435° from Y Feed F240.000 per min Spindle G97 S2000");
	const arc = readable(await hoverAt(document, 7, "G03"));
	assert.match(arc, /^G3 Arc counter-clockwise · XY plane/);
	assert.match(arc, /Radius R10\.000 Sweep 90\.000° Center X10\.000 Y15\.000 Path length /);
	assert.doesNotMatch(arc, /Circle length/, "a flat arc's path is its circle length");
	assert.match(readable(await hoverAt(document, lineOf(document, "G01 X["), "G01")), /Linear feed 1\/12 KAIJU Sense/);
	assert.match(readable(await hoverAt(document, lineOf(document, "G53"), "G00")), /Start G54 End G53 Change/);
});

// The angle rows of the last line but one, after `setup`.
async function anglesOf(setup, move, mode = "mill") {
	const document = await open(`${setup}\n${move}\nM30`, mode);
	const md = await hoverAt(document, document.lineCount - 2, /G0?[0-3]/.exec(move)[0]);
	assertRenders(md);
	return (readable(md).match(/(?:(?:Angle|Taper) [↗↘↙↖](?: [\d.]+° from [XYZC])+|Ramp [↑↓] [\d.]+° (?:up|down|toward [XYC][+-]))/g) || []).join(" ");
}

test("a mill move has its angle in the plane, and its ramp out of it", async () => {
	const g17 = "G21 G17 G90 G94\nG00 X0. Y0. Z0.";
	assert.equal(await anglesOf(g17, "G01 X-10. Y5. F100."), "Angle ↖ 26.565° from X 63.435° from Y");
	assert.equal(await anglesOf(g17, "G01 X10. Y-10. Z-1. F100."), "Angle ↘ 45.000° from X 45.000° from Y Ramp ↓ 4.045° down");
	assert.equal(await anglesOf(g17, "G01 Y10. Z1. F100."), "Ramp ↑ 5.711° up");
	assert.equal(await anglesOf(g17, "G02 I10. Z-2. F100."), "Ramp ↓ 1.823° down", "a helix");
	for (const flat of ["G01 X10. F100.", "G01 Z-5. F100.", "G02 X10. Y10. I10. J0. F100."]) assert.equal(await anglesOf(g17, flat), "", flat);
	assert.equal(await anglesOf(g17.replace("G17", "G18"), "G01 X10. Y-1. Z5. F100."), "Angle ↗ 26.565° from X 63.435° from Z Ramp ↓ 5.111° toward Y-");
	assert.equal(await anglesOf(g17.replace("G17", "G19"), "G01 X1. Y10. F100."), "Ramp ↑ 5.711° toward X+");
	assert.equal(await anglesOf("G21 G17 G90 G94\nG00 X0.", "G01 X10. Y5. F100."), "", "Y's start is unknown");
});

test("a lathe move has its taper from Z and X, also with C held still", async () => {
	const turning = "G21 G18 G40 G98\nG00 X40. Z0.";
	for (const setup of [turning, `${turning} C90.`]) {
		assert.equal(await anglesOf(setup, "G01 X44. Z-20. F100.", "latheDiameter"), "Taper ↖ 5.711° from Z 84.289° from X");
	}
	assert.equal(await anglesOf(turning, "G01 X42. Z-1. F100.", "latheDiameter"), "Taper ↖ 45.000° from Z 45.000° from X", "X is cut at its radius");
	assert.equal(await anglesOf(turning, "G01 X42. Z-1. F100.", "latheRadius"), "Taper ↖ 63.435° from Z 26.565° from X");
	assert.equal(await anglesOf(turning, "G00 X50. Z5.", "latheDiameter"), "Angle ↗ 45.000° from Z 45.000° from X", "a rapid cuts no taper");
	assert.equal(await anglesOf(turning, "G01 Z-20. F100.", "latheDiameter"), "");
	assert.equal(await anglesOf("G21 G17 G40 G98\nG00 X40. Y0. Z0.", "G02 I-10. J0. Z-2. F100.", "latheDiameter"), "Ramp ↓ 1.823° down", "a live-tool helix");
	assert.equal(await anglesOf(`${turning} C0.`, "G01 X44. Z-20. C90. F100.", "latheDiameter"), "");
	assert.equal(await anglesOf(`${turning.replace("G18", "G17")} Y0.`, "G01 X20. Y10. F100.", "latheDiameter"), "Angle ↖ 45.000° from X 45.000° from Y", "a Y move is a milling move");
	const arc = await open(`${turning} C0.\nG02 X50. Z-5. R5. F100.\nM30`, "latheDiameter");
	assert.match(readable(await hoverAt(arc, 2, "G02")), /Radius R5\.000 Sweep 90\.000°/, "an arc keeps its shape with C still");
});

test("polar interpolation is angled as milling, and its second axis is C", async () => {
	const polar = "G21 G18 G40 G98\nG00 X40. Z2. C0.\nG12.1";
	assert.equal(await anglesOf(polar, "G01 X20. C10. Z-1. F100.", "latheDiameter"), "Angle ↖ 45.000° from X 45.000° from C Ramp ↓ 11.977° down");
	assert.equal(await anglesOf(polar, "G01 C-10. F100.", "latheDiameter"), "");
	assert.equal(await anglesOf(`${polar}\nG13.1`, "G01 X44. Z-18. F100.", "latheDiameter"), "Taper ↖ 5.711° from Z 84.289° from X");
	const document = await open(`${polar}\nG03 X20. C10. R30. F100.\nM30`, "latheDiameter");
	assert.match(readable(await hoverAt(document, 3, "G03")), /· XC plane KAIJU Sense Start End Change X 40\.000 20\.000 -20\.000 C 0\.000 10\.000 \+10\.000 Z .*Center X-11\.231 C-15\.616 Path length /);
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

test("a macro on a line Trace didn't reach shows the value assigned, whatever follows it", async () => {
	const document = await open("GOTO 99;\n#50=6.;\n#51=7. #52=[#51+1.](EIGHT);\nG1 X#50 Y#51 Z#52;\nN99 M30;");
	const shown = [];
	for (const macro of ["#50", "#51", "#52"]) shown.push(/Resolved (.*?) No executed value/.exec(readable(await hoverAt(document, 3, macro)))?.[1]);
	assert.deepEqual(shown, ["6", "7", "8"]);
});

test("a macro shows its name, and how its values changed", async () => {
	const document = await open(MILL);
	const counter = await hoverAt(document, lineOf(document, "G01 X["), "#110");
	assert.match(readable(counter), /^#110 PASS 1\/12 KAIJU Sense Resolved 1 Occurrence Value 1 1 2 2 3 3 4 4 5 5 Occurrence Value 8 8 9 9 10 10 11 11 12 12 Source Line 3/);
	assert.equal((counter.value.match(/charts-green/g) || []).length, 9, "only the first occurrence has nothing before it");
	assert.match(readable(await hoverAt(document, lineOf(document, "G01 X["), "#100")), /^#100 STEP OVER/);
	const unknown = await open("G00 X#999\nM30");
	assert.match(readable(await hoverAt(unknown, 0, "#999")), /^#999 KAIJU Sense No definition found/);
});

test("each row's first value is coloured against the occurrence before it", async () => {
	const document = await open("#1=0\nWHILE [#1 LT 30] DO1\n#1=#1+1\nG0 X#1\nEND1\nM30", "mill", 0);
	const uncoloured = async () => [...(await hoverAt(document, 3, "#1")).value.matchAll(/<br>&nbsp;((?:&nbsp;)*)(<span[^>]*>)?<samp>([^<]*)</g)].filter(match => !match[2]).map(match => match[3]);
	assert.deepEqual(await uncoloured(), ["1"], "26 rose from 25");
	await clickLink(await hoverAt(document, 3, "#1"), "Occurrence 26");
	for (let step = 0; step < 11; step++) await clickLink(await hoverAt(document, 3, "G0"), "Previous");
	assert.match(readable(await hoverAt(document, 3, "#1")), /Resolved 15 Occurrence Value 13 13 14 14 15 15/);
	assert.deepEqual(await uncoloured(), [], "13 rose from 12");
});

test("the arrows choose another occurrence and read the tooltip again", async () => {
	const document = await open(MILL, "mill", 0);
	const line = lineOf(document, "G01 X[");
	const first = await hoverAt(document, line, "G01");
	assert.deepEqual(getLinks(first).map(link => link.title), ["Occurrence 1 of 12. Open in Macro Hunter", "Next occurrence"], "nothing before the first");
	host.executed.length = 0;
	await clickLink(first, "Next");
	assert.deepEqual(host.executed.slice(1).map(({ id }) => id), ["editor.action.hideHover", "editor.action.showHover"]);
	const { active } = vscode.window.activeTextEditor.selection;
	assert.deepEqual([active.line, active.character], [line, 1], "the caret is where it was hovered");
	const second = await hoverAt(document, line, "G01");
	assert.match(readable(second), /Linear feed 2\/12 KAIJU Sense Start End Change X 5\.000 10\.000/);
	await clickLink(await hoverAt(document, line, "#110"), "Occurrence 12");
	const last = await hoverAt(document, line, "G01");
	assert.deepEqual(getLinks(last).map(link => link.title), ["Previous occurrence", "Occurrence 12 of 12. Open in Macro Hunter"]);
	const bar = () => host.statusBarItems.find(item => item.visible && item.tooltip && /Modal state/.test(item.tooltip.value)).tooltip;
	await host.showEditor(document, line);
	assert.match(readable(bar()), /line 11 12\/12 KAIJU Sense/);
	host.executed.length = 0;
	await clickLink(bar(), "Previous");
	assert.deepEqual(host.executed.map(({ id }) => id), ["kaijuNC.sense.selectOccurrence"], "VS Code refreshes this tooltip itself");
	assert.match(readable(bar()), /line 11 11\/12 KAIJU Sense/);
	document.version++;
	await clickLink(second, "Previous");
	document.version--;
	assert.match(readable(await hoverAt(document, line, "G01")), /Linear feed 11\/12/, "a tooltip from before an edit does nothing");
});

test("the count opens Macro Hunter on the line", async () => {
	const document = await open(MILL, "mill", 0);
	const line = lineOf(document, "G01 X[");
	const other = host.editorFor(document, 0);
	const md = await hoverAt(document, line, "G01");
	vscode.window.activeTextEditor = undefined;
	vscode.window.visibleTextEditors = [other];
	const { showTextDocument } = vscode.window;
	vscode.window.showTextDocument = async () => vscode.window.activeTextEditor = other;
	try {
		await clickLink(md, "Occurrence 1 of 12");
	} finally {
		vscode.window.showTextDocument = showTextDocument;
	}
	assert.equal(other.selection.active.line, line);
	assert.ok(host.executed.some(({ id }) => id === "kaijuNC.macroHistory"));
	vscode.window.activeTextEditor = undefined;
	vscode.window.visibleTextEditors = [];
	await clickLink(md, "Occurrence 1 of 12");
	await clickLink(md, "Next");
});

test("a link's arguments survive a % in the file name", async () => {
	const document = host.makeTextDocument(MILL, "c%3A 50%25 done.nc");
	const { getOccurrencePlace } = require("../src/kaijuSense/occurrence");
	const card = createHoverCard(getHoverStyle(true));
	card.header(card.badge("G1", "cut"), { stepper: { place: getOccurrencePlace(document, 3, 4), occurrence: 1, count: 3 } });
	for (const link of getLinks(card.markdown())) assert.equal(link.arguments[0].uri, "file:///c%3A 50%25 done.nc");
});

test("a macro shows the values around the selected occurrence, and the last five", async () => {
	const document = await open("(#7 depth)\n#7 = 0\nWHILE [#7 LT 40] DO1\n#7 = #7 + 0.5\nG01 Z-#7 F100.\nEND1\nM30");
	const { selectOccurrence } = require("../src/kaijuSense/occurrence");
	const numbersAt = async occurrence => {
		selectOccurrence(document, 4, occurrence - 1);
		const md = await hoverAt(document, 4, "#7");
		assertRenders(md);
		const text = readable(md);
		const [, resolved] = /Resolved ([\d.]+)/.exec(text);
		const rows = [...text.matchAll(/Occurrence Value ([\d. ]+)/g)].map(([, row]) => row.trim().split(" ").map(Number));
		for (const row of rows) row.forEach((value, index) => { if (index % 2) assert.equal(value, row[index - 1] / 2, text); });
		assert.equal(Number(resolved), occurrence / 2);
		return rows.map(row => [row[0], row.at(-2)]);
	};
	assert.deepEqual(await numbersAt(1), [[1, 5], [76, 80]]);
	assert.deepEqual(await numbersAt(40), [[38, 42], [76, 80]]);
	assert.deepEqual(await numbersAt(75), [[71, 75], [76, 80]]);
	assert.deepEqual(await numbersAt(78), [[1, 5], [76, 80]]);
	const few = await open("#8 = 0\nWHILE [#8 LT 7] DO1\n#8 = #8 + 1\nEND1\nIF [#8 GT 99] THEN #9 = 1\nM30");
	assert.match(readable(await hoverAt(few, 2, "#8")), /Occurrence Value 1 1 2 2 3 3 4 4 5 5 Occurrence Value 6 6 7 7 Source/);
});

test("a value far into a long loop is read without blocking, unless the hover closes", async () => {
	const document = await open("(#7 pass)\n#7 = 0\nWHILE [#7 LT 30000] DO1\n#7 = #7 + 1\nG01 X#7 F100.\nEND1\nM30");
	require("../src/kaijuSense/occurrence").selectOccurrence(document, 4, 19999);
	const provide = token => Promise.all(host.registered.hoverProviders.map(provider => provider.provideHover(document, new Position(4, 6), token)));
	assert.deepEqual((await provide({ isCancellationRequested: true })).filter(Boolean), []);
	const [hover] = (await provide({ isCancellationRequested: false })).filter(Boolean);
	assert.match(readable(hover.contents[0]), /^#7 pass 20000\/30000 KAIJU Sense Resolved 20000 Occurrence Value 19998 19998 19999 19999 20000 20000 20001 20001 20002 20002 Occurrence Value 29996 29996/);
});

test("a macro resolved on only some occurrences isn't numbered by them", async () => {
	const document = await open("#1 = 0\nWHILE [#1 LT 4] DO1\n#1 = #1 + 1\nIF [#1 GT 2] THEN #2 = #1\nEND1\nM30");
	const md = await hoverAt(document, 3, "#2");
	assertRenders(md);
	assert.match(readable(md), /^#2 1\/4 KAIJU Sense Resolved in 2 of 4 occurrences 3 4 Source/);
	assert.equal(getLinks(md).filter(link => /^Occurrence \d+$/.test(link.title)).length, 0);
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
	// The tooltip gives full names; the bar itself gives the short ones.
	for (const entry of ["G01 Linear interpolation", "G90 <Absolute>", "G94 Feed per minute", "M03 Spindle on, CW", "G54 Work coordinate system 1"]) assert.ok(tooltip.includes(entry), `${entry}: ${tooltip}`);
});

test("the machine's own name for a code comes first, then the setting's", async () => {
	configurationValues.set("kaijuNC.sense.statusBarVerbose", true);
	configurationValues.set("kaijuNC.sense.statusBarSyntaxColors", false);
	configurationValues.set("kaijuNC.sense.modalNames", { G90: "Setting 90", M03: "Setting 3" });
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...machine.GENERIC_MACHINE_PROFILE, id: "named", label: "Named", machineMode: "mill", codeNames: { "spindle.clockwise": "<Forward>" } }]);
	const document = host.makeTextDocument("G90 G00 X1. M3", `tooltips-${documents++}.nc`);
	await machine.setMachineProfile(document, "named");
	await host.showEditor(document, 0);
	const item = host.statusBarItems.find(candidate => candidate.visible && candidate.tooltip && /Modal state/.test(candidate.tooltip.value));
	assert.match(item.text, /G00 \(Rapid\) G90 \(Setting 90\).* M03 \(<Forward>\)/);
	assert.match(readable(item.tooltip), /M03 <Forward>/);
	assertRenders(item.tooltip);
	// Coloured, one item per code: still the short name on the bar, the full one in the tooltip.
	configurationValues.set("kaijuNC.sense.statusBarSyntaxColors", true);
	const wcs = host.makeTextDocument("G90 G00 X1. M3\nG54 M8", `tooltips-${documents++}.nc`);
	await machine.setMachineProfile(wcs, "named");
	await host.showEditor(wcs, 1);
	const texts = host.statusBarItems.filter(candidate => candidate.visible && candidate.tooltip && /Modal state/.test(candidate.tooltip.value)).map(candidate => candidate.text);
	for (const text of ["G00 (Rapid)", "G90 (Setting 90)", "M03 (<Forward>)", "G54 (WCS 1)", "M08 (Flood)"]) assert.ok(texts.includes(text), `${text}: ${texts}`);
	const colored = host.statusBarItems.find(candidate => candidate.visible && candidate.text === "G54 (WCS 1)");
	assert.match(readable(colored.tooltip), /G54 Work coordinate system 1/);
	assert.match(readable(colored.tooltip), /M08 Flood coolant on/);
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

test("a macro the run gave a value shows it without a definition, and an assumed zero doesn't", async () => {
	const document = await open("G65 P3 A7. B2.\n#[100+9]=12.\nG0 X0. Y0. Z0.\nG1 X#109 F100.\nG1 X[#5041+1.]\n#3=#999+1\nG1 X#998\nM30\nO3\nG1 X#1 Y#2 F50.\nM99");
	const at = async (line, macro) => readable(await hoverAt(document, line, macro));
	assert.equal(await at(3, "#109"), "#109 KAIJU Sense Resolved 12");
	assert.equal(await at(4, "#5041"), "#5041 KAIJU Sense Resolved 12");
	assert.equal(await at(9, "#1"), "#1 KAIJU Sense Resolved 7");
	assert.equal(await at(9, "#2"), "#2 KAIJU Sense Resolved 2");
	for (const [line, macro] of [[5, "#999"], [6, "#998"]]) assert.match(await at(line, macro), /No definition found/, macro);
});
