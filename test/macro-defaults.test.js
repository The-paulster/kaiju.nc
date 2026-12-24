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
	for (const token of ["[150.000]", "[@1+2]", "[@#101]", "[@#101+1]", "[@1e3]", "[@]", "[@1.2", "[@1.2] trailing"]) {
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

test("the header ends at the first G or M code, with or without spaces around it", () => {
	const drawn = source => {
		const trace = buildExecutionTrace(makeDocument(source), { includePlaybackData: true, initialMacroOverrides: { "#1": 9 } });
		return trace.executionEntries.filter(entry => /X#/.test(entry.sourceLine)).map(entry => entry.macroValues["#1"]);
	};
	const spaced = "(#1 = M6 DEPTH)\n#1=3.\nN10 G21 G90\nN20 G1 X#1 F100.\n#1=20.\nN40 G1 X#1\nM30";
	for (const source of [spaced, spaced.replace("G21 G90", "G21G90"), spaced.replace(/(N\d+) (\w+) /g, "$1$2"), spaced.replace("#1=3.", "#m6_depth=3.")]) {
		assert.deepEqual(drawn(source), [9, 20], source);
	}
});

test("Decomposition resolves bracket-at defaults like braces without requesting an input", async () => {
	const document = makeDocument("(#100 = Diameter [mm][@150.000])\nG0 X#100\nM30");
	const result = await decomposeDocument(document, { promptForUnknownMacros: false });
	assert.match(result.text, /G00 X150/);
	const braces = await decomposeDocument(makeDocument("(#100 = Diameter [mm]{150.000})\nG0 X#100\nM30"), { promptForUnknownMacros: false });
	assert.equal(result.text, braces.text);
});

test("a header default can copy another macro's header default", () => {
	const document = makeDocument("(#100 = Start thickness [@27.000])\n(#160 stored start thickness [mm][@#100])\nIF[#100 NE #160] GOTO 9\nM30\nN9 #3000 = 1 (CHANGED)\nM30");
	assert.equal(buildInitialMacroDefaults(document).get("#160"), 27);
	assert.equal(buildMacroAliasMap(document).get("#STORED_START_THICKNESS"), "#160");
	const trace = buildExecutionTrace(document);
	assert.equal(trace.status, "ready");
	assert.equal(trace.assumptions.size, 0);
	// Any order, through a chain, with either marker.
	const chained = buildInitialMacroDefaults(makeDocument("(#102 {#101})\n(#101 [@ #100 ])\n(#100 [@-4.5])\nG0 X1"));
	assert.deepEqual([...chained].sort(), [["#100", -4.5], ["#101", -4.5], ["#102", -4.5]]);
	// A missing target, a loop or an expression gives no default.
	for (const header of ["(#100 [@#101])", "(#100 [@#101])\n(#101 [@#100])", "(#100 [@#100])", "(#101 [@3.])\n(#100 [@#101+1])", "(#101 [@3.])\n(#100 [@#[101]])"]) {
		assert.equal(buildInitialMacroDefaults(makeDocument(`${header}\nG0 X#100`)).has("#100"), false, header);
	}
	// A header assignment is not a default to copy.
	assert.equal(buildInitialMacroDefaults(makeDocument("#101 = 3. (depth)\n(#100 [@#101])\nG0 X#100")).has("#100"), false);
});

test("the header ends at a G or M code, not at a macro name that looks like one", () => {
	const names = source => [...buildMacroAliasMap(makeDocument(source)).keys()];
	assert.ok(names("(#100 = M6 TAP DEPTH)\n#m6_tap_depth=12.\n#1=#g54_shift\n(#101 = DRILL DIA [@5.])\nG0 X#101").includes("#DRILL_DIA"));
	for (const block of ["G0 X#100", "N10G90G0X0.", "#100=1. M5", "g0"]) {
		assert.equal(names(`(#100 = DEPTH)\n${block}\n(#101 = DRILL DIA)`).includes("#DRILL_DIA"), false, block);
	}
});
