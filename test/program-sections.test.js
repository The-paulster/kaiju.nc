const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const manifest = require("../package.json");

const host = installFakeHost();
const { buildExecutionTrace, readProgramFlow } = require("../src/MetaExecutionTrace");
const { getProgramSections } = require("../src/MetaProgramSections");
const { provideDocumentSymbols, registerKaijuSenseStickySections } = require("../src/kaijuSense/stickySections");

const outline = source => provideDocumentSymbols(makeDocument(source)).map(function show(symbol) {
	return { name: symbol.name, lines: [symbol.range.start.line, symbol.range.end.line], ...(symbol.children.length ? { children: symbol.children.map(show) } : {}) };
});

test("Trace counts every jump, and says where it stopped", () => {
	const trace = buildExecutionTrace(makeDocument("#1=0\nN10 #1=#1+1\nIF[#1LT4]GOTO10\nWHILE[#2LT2]DO1\n#2=#2+1\nEND1\nGOTO[#1*5]\nG0 X1\nN20\nM30"));
	const jumps = [...trace.jumps].map(([from, targets]) => [from, [...targets]]);
	assert.deepEqual(jumps, [[2, [[1, 3]]], [5, [[3, 2]]], [3, [[6, 1]]], [6, [[8, 1]]]]);
	assert.equal(trace.stopLine, 9);
	const capped = buildExecutionTrace(makeDocument("#1=0\nN10\n#1=#1+1\nGOTO10\nN20\nM30"), { maxExecutionSteps: 100 });
	assert.equal(capped.stopReason, "capped");
	assert.ok(capped.stopLine >= 1 && capped.stopLine <= 3);
});

test("the program's flow is read as an execution reads it", () => {
	const flow = readProgramFlow(makeDocument("N010 (GOTO 5)\nIF[#1EQ2]GOTO 20\nGOTO#5\nGOTO99\nWHILE[#1LT3]DO1\nEND1\nN20\nN20\nM30"));
	assert.deepEqual(flow.labels.map(label => [label.lineNumber, label.number, label.text]), [[0, "10", "N010"], [6, "20", "N20"], [7, "20", "N20"]]);
	assert.deepEqual(flow.gotos.map(({ lineNumber, target, computed, condition, targetLine }) => [lineNumber, target, computed, condition && condition.replace(/^\[|\]$/g, ""), targetLine]), [
		[1, "20", false, "#1EQ2", 6], [2, "#5", true, undefined, undefined], [3, "99", false, undefined, undefined]
	]);
	assert.deepEqual(flow.loops.map(loop => [loop.lineNumber, loop.doNumber, loop.endLine]), [[4, "1", 5]]);
	configurationValues.set("kaijuNC.machineProfiles.blockDelete", true);
	try {
		assert.deepEqual(readProgramFlow(makeDocument("N10\n/GOTO10\nM30")).gotos, [], "a deleted block doesn't jump");
	} finally { configurationValues.delete("kaijuNC.machineProfiles.blockDelete"); }
});

test("N codes sit under their tool, also when the N line comes just before the tool change", () => {
	assert.deepEqual(outline("%\nN1\nG21\nN100 (FACE)\n\n(FACE MILL)\nT1 M6\nG0 X0\nN110\nG1 X1\nT2 M6\nG0 X2\nN200 T3 M6\nM30"), [
		{ name: "N1", lines: [1, 2] },
		{ name: "T1", lines: [6, 9], children: [{ name: "N100", lines: [3, 7] }, { name: "N110", lines: [8, 9] }] },
		{ name: "T2", lines: [10, 11] },
		{ name: "T3", lines: [12, 13], children: [{ name: "N200", lines: [12, 13] }] }
	]);
	assert.deepEqual(outline("T0101\nN1\nG0 X1\nT0101\nN2\nG0 X2").map(entry => [entry.name, entry.children.length]), [["T0101", 2]], "a repeated call is the same tool");
	assert.deepEqual(outline("O1\nT1 M6\nN20\nM30\nO2\nN10\nG1 X1\nM99\nO3\nN10\nG0 X1\nT2 M6\nM99"), [
		{ name: "T1", lines: [1, 3], children: [{ name: "N20", lines: [2, 3] }] },
		{ name: "O2", lines: [4, 4] },
		{ name: "N10", lines: [5, 7] },
		{ name: "O3", lines: [8, 8] },
		{ name: "N10", lines: [9, 10] },
		{ name: "T2", lines: [11, 12] }
	], "a program without a tool is under none");
	assert.deepEqual(outline("G0 X0\n(N10 T1)\nM30"), []);
	assert.deepEqual(outline(""), []);
});

test("a mill's tool group starts at M6, not where the next tool is selected", () => {
	const groups = source => getProgramSections(makeDocument(`G17 G54\n${source}\nM30`)).toolGroups.map(({ tool, startLine, lineNumber, endLine, comment }) => [tool, startLine, lineNumber, endLine, comment]);
	assert.deepEqual(groups("T1 M6 (FACE)\nT2\nG0 X1. Y1.\nN20 (NEXT)\nT2 M6 (DRILL)\nT1\nG0 X2."), [["T1", 1, 1, 3, "FACE"], ["T2", 4, 5, 8, "DRILL"]]);
	assert.deepEqual(groups("N10\nT1 (FACE)\nM6\nG0 X1. Y1. T2 (DRILL)\nN20\nM6\nG0 X2."), [["T1", 1, 3, 4, "FACE"], ["T2", 5, 6, 8, "DRILL"]]);
	assert.deepEqual(groups("T1\nG0 X1. Y1.\nT2\nG0 X2."), [["T1", 1, 1, 2, ""], ["T2", 3, 3, 5, ""]], "no M6: T changes the tool");
});

test("a program numbering every line keeps only the N lines that mean something", () => {
	const lines = Array.from({ length: 30 }, (_, index) => `N${index + 1} G1 X${index}.`);
	lines[4] = "N5 T1 M6";
	lines[9] = "N10 (ROUGH) G1 X1.";
	lines[14] = "N15 IF[#1EQ1]GOTO20";
	lines[24] = "N25";
	const document = makeDocument(lines.join("\n"));
	const names = value => value.sections.map(section => section.text);
	assert.deepEqual(names(getProgramSections(document)), ["N5", "N10", "N20", "N25"]);
	assert.equal(getProgramSections(document).hiddenLabels, 26);
	assert.deepEqual(names(getProgramSections(document, [28])), ["N5", "N10", "N20", "N25", "N29"]);
	assert.equal(getProgramSections(makeDocument(lines.slice(0, 10).join("\n"))).hiddenLabels, 0, "a short program shows them all");
});

test("the outline is always there, and the sticky setting only pins its lines", async t => {
	const { workspace } = require("vscode");
	const { getConfiguration } = workspace;
	const pinned = () => configurationValues.get("editor.stickyScroll.defaultModel");
	workspace.getConfiguration = (section, scope) => ({
		...getConfiguration(section, scope),
		inspect: key => section === "editor.stickyScroll" ? { globalLanguageValue: configurationValues.get(`${section}.${key}`) } : {}
	});
	t.after(() => { workspace.getConfiguration = getConfiguration; });
	registerKaijuSenseStickySections({ subscriptions: [] });
	const providers = host.registered.symbolProviders;
	assert.equal(providers.length, 1);
	assert.equal(providers[0].provideDocumentSymbols(makeDocument("N10\nM30"))[0].name, "N10");
	assert.equal(pinned(), undefined);
	assert.equal(manifest.contributes.configurationDefaults["[gcode]"]["editor.stickyScroll.defaultModel"], "foldingProviderModel", "nothing is pinned from the outline by default");
	const config = workspace.getConfiguration("kaijuNC.sense");
	await config.update("stickySections.enabled", true);
	assert.equal(pinned(), "outlineModel");
	await config.update("stickySections.enabled", false);
	assert.equal(pinned(), undefined);
	assert.equal(providers.length, 1, "the outline stays");
});
