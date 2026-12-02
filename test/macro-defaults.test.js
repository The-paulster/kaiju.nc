const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildInitialMacroDefaults, buildMacroAliasMap } = require("../src/MetaMacroEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");

test("bracket-at header defaults match brace defaults including signs and decimals", () => {
	for (const number of ["150.000", "0", "-12.5", "+.25", "2.", "-.5"]) {
		const braces = makeDocument(`(#100 = Diameter [mm]{ ${number} })\nG0 X#100`);
		const brackets = makeDocument(`(#100 = Diameter [mm][@ ${number} ])\nG0 X#100`);
		assert.deepEqual(buildInitialMacroDefaults(brackets), buildInitialMacroDefaults(braces));
		assert.equal(buildInitialMacroDefaults(brackets).get("#100"), Number(number));
		assert.deepEqual(buildMacroAliasMap(brackets), buildMacroAliasMap(braces));
	}
});

test("bracket-at defaults retain header, trailing-literal and first-label rules", () => {
	for (const token of ["[150.000]", "[@1+2]", "[@#101]", "[@1e3]", "[@]", "[@1.2", "[@1.2] trailing"]) {
		assert.equal(buildInitialMacroDefaults(makeDocument(`(#100 = Diameter [mm]${token})\nG0 X#100`)).has("#100"), false, token);
	}
	assert.equal(buildInitialMacroDefaults(makeDocument("G0 X0.\n(#100 = Diameter [mm][@150.000])")).has("#100"), false);
	assert.equal(buildInitialMacroDefaults(makeDocument("(#100 = Diameter [mm][@150.000])\n(#100 = Diameter [mm][@200.000])")).get("#100"), 150);
	assert.equal(buildInitialMacroDefaults(makeDocument("(#100 = Diameter [mm])\n(#100 = Diameter [mm][@200.000])")).has("#100"), false);
});

test("a header default needs no name and creates no alias", () => {
	for (const label of ["#100 [@3.000]", "#100[@3.000]", "#100 = [@3.000]", "#100 {3.000}", "#100 [mm][@3.000]"]) {
		const document = makeDocument(`(${label})\nG0 X#100\nM30`);
		assert.equal(buildInitialMacroDefaults(document).get("#100"), 3, label);
		assert.equal(buildMacroAliasMap(document).size, 0, label);
		assert.equal(buildExecutionTrace(document).status, "ready", label);
	}
	const named = makeDocument("(#100 [@3.000])\n(#100 = Diameter [@9.000])\nG0 X#100");
	assert.equal(buildInitialMacroDefaults(named).get("#100"), 3, "the first comment sets the value");
	assert.equal(buildMacroAliasMap(named).get("#DIAMETER"), "#100", "a later name still applies");
	for (const label of ["#100 [mm]", "#100 [@#101]", "#100 [@3.] trailing"]) {
		assert.equal(buildInitialMacroDefaults(makeDocument(`(${label})\nG0 X#100`)).has("#100"), false, label);
	}
});

test("Trace seeds bracket-at defaults, preserves override precedence and later assignments", () => {
	const document = makeDocument("(#100 = Diameter [mm][@150.000])\nG0 X#100\n#100 = 20.\nG0 X#100\nM30");
	const trace = buildExecutionTrace(document, { includePlaybackData: true, includeExecutionEntries: true });
	assert.equal(trace.initialMacroValues["#100"], 150);
	assert.equal(trace.assumptions.size, 0);
	assert.equal(trace.executionEntries.find(entry => entry.lineNumber === 1).macroValues["#100"], 150);
	assert.equal(trace.executionEntries.find(entry => entry.lineNumber === 3).macroValues["#100"], 20);
	const overridden = buildExecutionTrace(document, { includePlaybackData: true, initialMacroValues: { "#100": 75 }, initialMacroOverrides: { "#100": 80 } });
	assert.equal(overridden.initialMacroValues["#100"], 80);
});

test("Decomposition resolves bracket-at defaults like braces without requesting an input", async () => {
	const document = makeDocument("(#100 = Diameter [mm][@150.000])\nG0 X#100\nM30");
	const result = await decomposeDocument(document, { promptForUnknownMacros: false });
	assert.match(result.text, /G00 X150/);
	const braces = await decomposeDocument(makeDocument("(#100 = Diameter [mm]{150.000})\nG0 X#100\nM30"), { promptForUnknownMacros: false });
	assert.equal(result.text, braces.text);
});
