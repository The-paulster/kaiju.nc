const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", rapidRate: 1000, samples: 24 };

function diagnosticsFor(source, code) {
	let warnings = [];
	updateDiagnostics(makeDocument(source), { set(uri, value) { warnings = value; }, delete() {} });
	return code === undefined ? warnings : warnings.filter(warning => warning.code === code);
}

function underlined(source, warning) {
	return source.split("\n")[warning.range.start.line].slice(warning.range.start.character, warning.range.end.character);
}

test("the first feed move made before any F is flagged once, on its motion code", () => {
	const source = "G90 G17\nG0 X0 Y0 Z10.\nG1 Z-1.\nX10.\nG1 X20. F100.\nX30.\nM30";
	const warnings = diagnosticsFor(source, "missingFeed");
	assert.equal(warnings.length, 1);
	assert.equal(warnings[0].range.start.line, 2);
	assert.equal(underlined(source, warnings[0]), "G1");
	assert.match(warnings[0].message, /before any feed rate is set/);
	assert.equal(warnings[0].severity, 1, "a caution, not an error");
});

test("a feed set earlier, or by a macro the engine can't resolve, is a feed", () => {
	assert.equal(diagnosticsFor("G0 X0 Y0\nG1 X1. F100.\nX2.\nM30", "missingFeed").length, 0);
	assert.equal(diagnosticsFor("#1=200\nG1 X1. F#1\nM30", "missingFeed").length, 0);
	assert.equal(diagnosticsFor("G1 X1. F#5\nX2.\nM30", "missingFeed").length, 0, "F#5 may come from the caller");
	assert.equal(diagnosticsFor("G0 X1.\nG0 Y2.\nG4 P1000\nG28 G91 Z0.\nM30", "missingFeed").length, 0, "rapids, dwells and reference returns need no feed");
});

test("canned cycles, full circles and F0 are feed moves too", () => {
	const cycle = "G0 X0 Y0 Z10.\nG81 X1. Y1. Z-1. R1.\nX2.\nG80\nM30";
	const cycleWarnings = diagnosticsFor(cycle, "missingFeed");
	assert.equal(cycleWarnings.length, 1);
	assert.equal(underlined(cycle, cycleWarnings[0]), "G81");
	assert.equal(diagnosticsFor("G0 X10. Y0\nG2 I-10.\nM30", "missingFeed").length, 1);
	const zero = diagnosticsFor("G1 X1. F0\nX2.\nG1 X3. F100.\nM30", "missingFeed");
	assert.equal(zero.length, 1);
	assert.match(zero[0].message, /zero feed rate/);
});

test("a feed missing because of G93 says so", () => {
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const messages = diagnosticsFor("G90 G0 X0. Y0.\nG93 G1 X10. F2.\nX20.\nG94 X30.\nM30", "missingFeed").map(warning => [warning.range.start.line, warning.message]);
		assert.deepEqual(messages.map(([line]) => line), [2, 3]);
		assert.match(messages[0][1], /without its own F\. In inverse time \(G93\)/);
		assert.match(messages[1][1], /after G93\. No F carries over/);
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});

test("subprograms that return with M99 inherit their feed and aren't flagged", () => {
	assert.equal(diagnosticsFor("O9001\nG1 X1.\nM99", "missingFeed").length, 0);
	const mainAndSub = diagnosticsFor("O1000\nG1 X1.\nM30\nO2000\nG1 X2.\nM99", "missingFeed");
	assert.equal(mainAndSub.length, 1, "a main program ending in M30 is still checked");
	assert.equal(mainAndSub[0].range.start.line, 1);
});

test("the feed check follows the executed path, not the order of the text", () => {
	const lines = source => diagnosticsFor(source, "missingFeed").map(warning => warning.range.start.line);
	assert.deepEqual(lines("GOTO10\nN20 G1 X1.\nM30\nN10 F100.\nGOTO20"), [], "F below the move runs first");
	assert.deepEqual(lines("GOTO10\nF100.\nN10 G1 X1.\nM30"), [2], "a skipped F sets nothing");
	assert.deepEqual(lines("#1=1\nIF[#1EQ1]THEN\nF100.\nELSE\nG1 X5.\nENDIF\nG1 X1.\nM30"), [], "the branch not taken isn't checked");
	assert.deepEqual(lines("#1=0\nIF[#1EQ1]THEN\nF100.\nENDIF\nG1 X1.\nM30"), [4]);
	assert.deepEqual(lines("G0 X0\nM30\nG1 X1."), [], "text after M30 isn't run");
	assert.deepEqual(lines("#1=0\nWHILE[#1LT3]DO1\nG1 X1. F0\n#1=#1+1\nEND1\nM30"), [2], "a loop reports a line once");
	const inline = "#1=0\nIF[#1EQ1]THEN F100. ELSE G1 X1.\nM30";
	const inlineWarnings = diagnosticsFor(inline, "missingFeed");
	assert.equal(inlineWarnings.length, 1);
	assert.equal(underlined(inline, inlineWarnings[0]), "G1");
});

test("the arc check follows the executed path, not the order of the text", () => {
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const lines = source => diagnosticsFor("G17 G90 G94 F100.\n" + source, undefined)
			.filter(warning => /^Illegal arc:/.test(warning.message)).map(warning => warning.range.start.line);
		assert.deepEqual(lines("G0 X0 Y0\nGOTO10\nG0 X50.\nN10 G2 X10. Y0 R5.\nM30"), [], "a skipped move doesn't shift the arc's start");
		assert.deepEqual(lines("G0 X0 Y0\nGOTO10\nN20 G2 X10. Y0 R5.\nM30\nN10 G0 X50.\nGOTO20"), [3], "the move that ran first does");
		assert.deepEqual(lines("G0 X0 Y0\n#1=0\nWHILE[#1LT2]DO1\nG2 X10. Y0 R[5-#1]\nG0 X0 Y0\n#1=#1+1\nEND1\nM30"), [4], "a bad pass of a loop is found, once");
		assert.deepEqual(lines("G0 X0 Y0\nM30\nG2 X10. Y0 R1."), [], "text after M30 isn't run");
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});

// Lines (from 1) with an illegal arc, each program in one mode.
const illegalArcs = (source, options = MILL) => [...motion.analyzeArcsInDocument(makeDocument(source), options)]
	.filter(([, arc]) => arc.validation.valid === false).map(([line]) => line + 1);

test("an arc from or to a place only a macro knows isn't called illegal", () => {
	const start = "G17 G90 G0 X0. Y0. Z0.\n";
	for (const block of ["G0 X#24\nG2 X30. Y0. R5. F100.", "G0 X#24 Y#25\nG3 X[#24+10.] Y#25 R5. F100.", "G2 X#24 Y0. R5. F100.", "G2 X#24 Y0. I50. F100.",
		"G18 G0 Z#26\nG2 X30. Z0. R5. F100.", "G91 G0 X#24\nX5.\nG90 G2 X30. Y0. R5. F100.", "G81 X#24 Z-5. R1. F100.\nG80\nG2 X30. Y0. R5. F100."]) {
		assert.deepEqual(illegalArcs(start + block), [], block);
	}
	// Known again, or never in doubt: X50. is too far for R5.
	for (const [block, line] of [["G0 X#24\nG0 X0.\nG2 X50. Y0. R5.", 4], ["G0 X#24\nG28 X0.\nG2 X50. Y0. R5.", 4], ["G0 X#24\nG2 X0. Y0. R5.\nX50. R5.", 4],
		["G0 X#24\nG53 X0.\nG2 X50. Y0. R5.", 4], ["G0 Z#26\nG2 X50. Y0. R5.", 3], ["G81 X0. Z#26 R1. F100.\nG80\nG2 X50. Y0. R5.", 4], ["G4 X#1\nG2 X50. Y0. R5.", 3], ["G28 X#24\nG2 X50. Y0. R5.", 3]]) {
		assert.deepEqual(illegalArcs(start + block), [line], block);
	}
	assert.deepEqual(illegalArcs(`${start}G0 X#24\nG2 X30. Y0. F100.`), [3], "neither R nor a centre is wrong wherever it starts");
	const lathe = { ...MILL, machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "dmgMori" };
	assert.deepEqual(illegalArcs("G18 G0 X20. Z0.\nU#1\nG2 X40. Z-1. R1. F0.1\nX60. Z-1. R1.", lathe), [4], "U");
	assert.deepEqual(illegalArcs("G0 X40. Z0. C0.\nG12.1\nG1 C#3 F100.\nG2 X10. C5. R1.\nX10. C50. R1.", lathe), [5], "C in polar interpolation");
	assert.deepEqual(illegalArcs("G0 X40. Z0. C0.\nG18\nG7.1 C20.\nG1 C#3 F100.\nG2 Z-1. C90. R1.\nG2 Z-1. C190. R1.", lathe), [6], "C on a cylinder");
	const command = { ...lathe, nonMotionCodes: "G325", positionAfterCode: { code: "G325", axes: [{ axis: "X", number: null, letter: "A" }] } };
	assert.deepEqual(illegalArcs("G18 G0 X20. Z0.\nG325 A#1\nG2 X40. Z-1. R1. F0.1\nG325 A0.\nG2 X40. Z-1. R1.", command), [5], "a machine's own command");
	assert.equal(diagnosticsFor("O9000\nG17 G90 G0 X0. Y0.\nG0 X#24\nG2 X30. Y0. R5. F100.\nM99").some(warning => /Illegal arc/.test(warning.message)), false);
});

test("a G2 or G3 on its own is no arc: the next block's is", () => {
	assert.deepEqual(illegalArcs("G17 G90 G0 X0. Y0.\nG2\nX10. Y0. R5. F100."), []);
	assert.deepEqual(illegalArcs("G17 G90 G0 X0. Y0.\nG3 F200.\nX10. Y0. R5."), []);
	assert.deepEqual(illegalArcs("G17 G90 G0 X0. Y0.\nG2\nX10. Y0."), [3], "no R or centre where it moves");
	assert.deepEqual(illegalArcs("G17 G90 G0 X0. Y0.\nG2 R5."), [2], "a circle can't be given by R");
});

test("under G16 arcs are checked against their Cartesian polar endpoints", () => {
	const polar = block => illegalArcs(`G17 G90 G16\nG0 X10. Y0.\n${block} F100.`);
	assert.deepEqual(polar("G3 X10. Y90. R10."), [], "a quarter circle: Y is an angle");
	assert.deepEqual(polar("G3 X10. Y90. R10. I5."), [3]);
	assert.deepEqual(polar("G3 X10. Y90."), [3]);
	assert.deepEqual(illegalArcs("G17 G90 G16\nG0 X10. Y0.\nG15\nG3 X10. Y90. R10. F100."), [4], "after G15 Y is a length");
	const row = motion.analyzeVisionRange(makeDocument("G17 G90 G16\nG0 X10. Y0.\nG3 X10. Y90. R10. F100."), undefined, MILL).rows.findLast(item => item.type === "motion");
	assert.deepEqual(row.warnings, []);
	assert.ok(Math.abs(row.end.x) < 1e-6 && Math.abs(row.end.y - 10) < 1e-6);
});

test("live, motion findings come from the one passive trace", async () => {
	const trace = require("../src/MetaExecutionTrace");
	const calls = [];
	const bad = trace.addTraceObserver(() => ({ visitLine() { throw new Error("observer"); }, finish() {} }));
	const good = trace.addTraceObserver(() => ({ visitLine: line => calls.push(line), finish: result => calls.push(result.status) }));
	const originalError = console.error;
	console.error = () => {};
	try {
		trace.scheduleExecutionTrace(makeDocument("GOTO10\nG0 X1.\nN10 M30", { uri: "observed.nc" }));
		await new Promise(resolve => setTimeout(resolve, 600));
		assert.deepEqual(calls, [0, 2, "ready"], "a failing observer doesn't affect the trace or other observers");
	} finally {
		console.error = originalError;
		bad.dispose();
		good.dispose();
	}
});

test("a feed computed from an assumed-zero macro isn't called F0", () => {
	assert.equal(diagnosticsFor("#10=#5*2\nG1 X1. F#10\nM30", "missingFeed").length, 0);
	assert.equal(diagnosticsFor("#10=0\nG1 X1. F#10\nM30", "missingFeed").length, 1);
	assert.equal(diagnosticsFor("#10=#5\nG1 X1. F0\nM30", "missingFeed").length, 1);
});

test("the feed check follows its setting", () => {
	configurationValues.set("kaijuNC.alerts.missingFeed.enabled", false);
	try {
		assert.equal(diagnosticsFor("G1 X1.\nM30", "missingFeed").length, 0);
	} finally {
		configurationValues.delete("kaijuNC.alerts.missingFeed.enabled");
	}
	assert.equal(motion.analyzeArcsInDocument(makeDocument("G0 X0 Y0\nG2 X10. Y0 R4.\nM30"), MILL).get(1).validation.valid, false);
	assert.deepEqual([...motion.analyzeArcsInDocument(makeDocument("G0 X0 Y0\nG2 X10. Y0 R4.\nM30"), MILL).keys()], [1]);
});

test("an address used twice in one block is flagged on the repeat", () => {
	const source = "G1 X10. X20. F100.";
	const warnings = diagnosticsFor(source, "duplicateAddress");
	assert.equal(warnings.length, 1);
	assert.equal(underlined(source, warnings[0]), "X20.");
	assert.match(warnings[0].message, /X appears twice in this block \(X10\. and X20\.\)/);
	assert.equal(diagnosticsFor("G1 X1. Y1. F100. F200.", "duplicateAddress").length, 1);
	assert.equal(diagnosticsFor("G2 X1. Y1. R1. R2. F100.", "duplicateAddress").length, 1);
});

test("repeatable words, separate blocks, comments and macro calls aren't flagged", () => {
	for (const source of [
		"G0 G90 G54 X1. Y1.",
		"M3 M8 S1000",
		"G1 X1. F100. (X2.)",
		"G1 X1. F100.; X2.",
		"G1 X10. ,R2. R3. F100.",
		"G65 P9000 A1. I1. J1. K1. I2. J2. K2.",
		"#1=1 #2=2",
		"IF[#1GT0]GOTO10"
	]) assert.equal(diagnosticsFor(source, "duplicateAddress").length, 0, source);
	configurationValues.set("kaijuNC.alerts.duplicateAddresses.enabled", false);
	try {
		assert.equal(diagnosticsFor("G1 X10. X20.", "duplicateAddress").length, 0);
	} finally {
		configurationValues.delete("kaijuNC.alerts.duplicateAddresses.enabled");
	}
});

test(",R corner rounding and ,C chamfer are their own words, not the arc radius or the C axis", () => {
	const words = motion.parseWords("G2 X20. Y10. R10. ,R1.");
	assert.deepEqual(words.map(word => word.letter), ["G", "X", "Y", "R", ",R"]);
	assert.equal(motion.parseWords("X10.,C1.")[1].letter, ",C");
	const document = makeDocument("G17 G90 G94\nG0 X0 Y0 Z0\nG1 X10. ,R2. F100.\nG2 X20. Y10. R10. ,R1.\nM30");
	const arcs = motion.analyzeArcsInDocument(document, MILL);
	assert.equal(arcs.get(3).validation.valid, true, "the arc uses R10., not ,R1.");
	const rows = motion.analyzeVisionRange(document, undefined, MILL).rows.filter(row => row.warnings && row.warnings.some(text => /corner/.test(text)));
	assert.equal(rows.length, 1, "the arc's corner has no move after it");
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		assert.equal(diagnosticsFor("G17 G90 G0 X0 Y0\nG1 X10. ,R2. F100.\n(note)\nN5\nX20. Y10.", "notSimulated").length, 0);
		const source = "G17 G90 G0 X0 Y0\nG1 X10. ,R2. F100.\nG0 X20. Y10.";
		const notes = diagnosticsFor(source, "notSimulated");
		assert.equal(notes.length, 1);
		assert.equal(underlined(source, notes[0]), ",R2.");
		assert.match(notes[0].message, /,R2\. isn't applied: the next block isn't a G1, G2 or G3 move/);
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});

test("an arc right after G28 is judged from machine zero, as on the control and in Vision", () => {
	// From X5 Y5 an R4 arc to X10 Y0 fits; from machine zero (the G28 home) it can't.
	const source = "G17 G90 G94\nG0 X5. Y5. Z0\nG91 G28 X0. Y0.\nG90 G2 X10. Y0 R4. F100.\nM30";
	assert.equal(motion.analyzeArcsInDocument(makeDocument(source), MILL).get(3).validation.valid, false);
	const row = motion.analyzeVisionRange(makeDocument(source), undefined, MILL).rows.find(candidate => candidate.type === "motion" && candidate.lineNumber === 4);
	assert.match(row.warnings.join(" "), /can't be drawn as programmed|Illegal arc/, "Vision agrees");
});

test("a modal arc line (G02 stays active) is checked like the G02 block itself", () => {
	const source = "G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 R5. F100.\nX20. Y0 R4.\nX30. Y0 R5.\nG1 X40.\nX50. Y0 R1.\nM30";
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const warnings = diagnosticsFor(source, undefined).filter(warning => /^Illegal arc:/.test(warning.message));
		assert.deepEqual(warnings.map(warning => warning.range.start.line), [3], "only the impossible continuation; G1 ends the arc mode");
		assert.equal(underlined(source, warnings[0]), "X20. Y0 R4.", "the whole block is underlined");
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});
