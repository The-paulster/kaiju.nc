const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machineMode = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { buildExecutionTrace, readProgramFlow } = require("../src/MetaExecutionTrace");

test.beforeEach(() => configurationValues.set("kaijuNC.alerts.unboundGCodes.enabled", true));
test.afterEach(() => configurationValues.delete("kaijuNC.alerts.unboundGCodes.enabled"));

test("unbound G-code alerts are off when the setting is unconfigured", () => {
	configurationValues.delete("kaijuNC.alerts.unboundGCodes.enabled");
	assert.equal(getUnboundWarnings("G123").length, 0);
	assert.equal(require("../package.json").contributes.configuration.find(section => section.properties["kaijuNC.alerts.unboundGCodes.enabled"]).properties["kaijuNC.alerts.unboundGCodes.enabled"].default, false);
});

function getDiagnostics(document) {
	let warnings = [];
	updateDiagnostics(document, {
		set(uri, value) { warnings = value; },
		delete() {}
	});
	return warnings;
}

function getUnboundWarnings(source) {
	return getDiagnostics(makeDocument(source)).filter(warning => warning.code === "unboundGCode");
}

function getRapidFeedWarnings(source) {
	return getDiagnostics(makeDocument(source)).filter(warning => warning.code === "rapidFeed");
}

test("rapid feed caution defaults on and highlights the feed word in yellow", () => {
	const source = "G00 x20.00 f1.00";
	const warnings = getRapidFeedWarnings(source);
	assert.equal(warnings.length, 1);
	assert.equal(warnings[0].severity, 1);
	assert.equal(warnings[0].source, "Kaiju Alert");
	assert.equal(source.slice(warnings[0].range.start.character, warnings[0].range.end.character), "f1.00");
	assert.equal(warnings[0].message, "Feed rate on a rapid block. Check whether a feed move was intended.");
	const section = require("../package.json").contributes.configuration.find(section => section.properties["kaijuNC.alerts.rapidFeed.enabled"]);
	assert.equal(section.properties["kaijuNC.alerts.rapidFeed.enabled"].default, true);
});

test("rapid feed caution supports compact words, word order and macro feeds", () => {
	for (const source of ["G0X20.00F1.00", "f1.00 g00 x20.00", "G00 F#100", "G0 F[#100 * 2.]", "G00 F0."]) {
		assert.equal(getRapidFeedWarnings(source).length, 1, source);
	}
});

test("rapid feed caution excludes protected text, expressions and inherited mode", () => {
	for (const source of [
		"G01 X20.00 F1.00", "G00 X20.00", "G00 X20.00 (F1.00)",
		"(G00) X20.00 F1.00", "<G00 F1.00>", "G00 <F1.00>",
		"#G0 = 1.\nF1.00", "G00 #F100 = 1.", "G[0] F1.00", "G#100 F1.00",
		"#100 = [G0]\nF1.00", "G00\nX20.00 F1.00", "G0.1 F1.00"
	]) {
		assert.equal(getRapidFeedWarnings(source).length, 0, source);
	}
});

test("rapid feed caution can be disabled", () => {
	configurationValues.set("kaijuNC.alerts.rapidFeed.enabled", false);
	try { assert.equal(getRapidFeedWarnings("G00 X20.00 F1.00").length, 0); }
	finally { configurationValues.delete("kaijuNC.alerts.rapidFeed.enabled"); }
	assert.equal(getRapidFeedWarnings("G00 X20.00 F1.00").length, 1);
});

test("rapid feed caution follows the active profile rapid binding", async () => {
	let stored = {};
	machineMode.initializeMachineMode({ workspaceState: {
		get(key, fallback) { return stored[key] || fallback; },
		async update(key, value) { stored[key] = value; }
	} });
	dialect.setCustomGCodeDialectProfiles([{
		id: "rapid-alert-custom", label: "Rapid Alert Custom",
		bindings: { mill: {}, lathe: { [dialect.G_CODE_OPERATIONS.MOTION_RAPID]: { code: 123 } } }
	}]);
	const document = makeDocument("G0 F1.00\nG123 F1.00", { uri: "rapid-alert-custom.nc" });
	try {
		await machineMode.setMachineMode(document, "latheDiameter");
		await machineMode.setGCodeDialect(document, "rapid-alert-custom");
		const warnings = getDiagnostics(document).filter(warning => warning.code === "rapidFeed");
		assert.deepEqual(warnings.map(warning => warning.range.start.line), [1]);
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
		machineMode.initializeMachineMode({ workspaceState: { get(key, fallback) { return fallback; }, async update() {} } });
	}
});

test("unbound G codes warn on exact ranges, including compact and decimal words", () => {
	const warnings = getUnboundWarnings("N10G123X1. g 012.2 G001 G12.10 G50 M123");
	assert.deepEqual(warnings.map(warning => [warning.range.start.character, warning.range.end.character]), [[3, 7], [11, 18]]);
	assert.equal(warnings[0].severity, 1);
	assert.equal(warnings[0].source, "Kaiju Alert");
	assert.match(warnings[0].message, /Lathe bindings.*FANUC \/ ISO/);
});

test("unbound G-code scanning excludes protected text, macro names, expressions and GOTO", () => {
	assert.equal(getUnboundWarnings("(G123) <G124>\n#G125 = 1.\n#100 = [G126]\nG#100 G[123] G#[#100] GOTO110\nN110 G01 X1.").length, 0);
});

test("unbound G-code alerts can be disabled and reenabled", () => {
	configurationValues.set("kaijuNC.alerts.unboundGCodes.enabled", false);
	try { assert.equal(getUnboundWarnings("G123").length, 0); }
	finally { configurationValues.set("kaijuNC.alerts.unboundGCodes.enabled", true); }
	assert.equal(getUnboundWarnings("G123").length, 1);
});

test("unbound G-code alerts use the active mode table", () => {
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		assert.deepEqual(getUnboundWarnings("G94 G12.1").map(warning => warning.message.split(" ")[0]), ["G12.1"]);
	} finally { configurationValues.delete("kaijuNC.chronoblade.machineMode"); }
	assert.deepEqual(getUnboundWarnings("G94 G12.1").map(warning => warning.message.split(" ")[0]), ["G94"]);
});

test("per-document custom G-code selection controls bindings and null cells", async () => {
	let stored = {};
	machineMode.initializeMachineMode({ workspaceState: {
		get(key, fallback) { return stored[key] || fallback; },
		async update(key, value) { stored[key] = value; }
	} });
	dialect.setCustomGCodeDialectProfiles([{
		id: "alert-custom", label: "Alert Custom",
		bindings: { mill: {}, lathe: { [dialect.G_CODE_OPERATIONS.MOTION_LINEAR]: { code: 123 } } }
	}]);
	const document = makeDocument("G1 G123", { uri: "alert-custom.nc" });
	try {
		await machineMode.setMachineMode(document, "latheDiameter");
		await machineMode.setGCodeDialect(document, "alert-custom");
		const warnings = getDiagnostics(document).filter(warning => warning.code === "unboundGCode");
		assert.equal(warnings.length, 1);
		assert.match(warnings[0].message, /^G1 .*Alert Custom/);
		await machineMode.setGCodeDialect(document, "fanucIso");
		assert.match(getDiagnostics(document).find(warning => warning.code === "unboundGCode").message, /^G123 .*FANUC \/ ISO/);
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
		machineMode.initializeMachineMode({ workspaceState: { get(key, fallback) { return fallback; }, async update() {} } });
	}
});

test("unresolved GOTO targets are checked with or without a separating space", () => {
	const warnings = getDiagnostics(makeDocument("GOTO 110\nGOTO110\nN100"));

	assert.equal(warnings.length, 2);
	assert.deepEqual(
		warnings.map(warning => ({
			line: warning.range.start.line,
			start: warning.range.start.character,
			end: warning.range.end.character,
			message: warning.message
		})),
		[
			{ line: 0, start: 5, end: 8, message: 'GOTO target "110" has no matching N label.' },
			{ line: 1, start: 4, end: 7, message: 'GOTO target "110" has no matching N label.' }
		]
	);
});

test("a computed GOTO that blocks the run is flagged once, where it happens", () => {
	const blocked = source => getDiagnostics(makeDocument(source)).filter(warning => /GOTO/.test(warning.message))
		.map(warning => [warning.code, warning.severity, warning.range.start.line, warning.range.start.character, warning.range.end.character, warning.message]);
	assert.deepEqual(blocked("#1=2\nIF[#1EQ2] GOTO[#1*100] (NEXT)\nN100\nM30"),
		[["blockedGoto", 0, 1, 10, 22, "Blocked GOTO. Could not find target N200. Trace stops here."]]);
	assert.deepEqual(blocked("GOTO#500\nN100\nM30"),
		[["blockedGoto", 1, 0, 0, 8, "Blocked GOTO. Could not find target N0. Trace stops here. KAIJU used 0 for #500, which this program doesn't set."]]);
	assert.deepEqual(blocked("GOTO200\nM30").map(item => item[0]), [undefined], "a literal target has the check as written");
	assert.deepEqual(blocked("#1=2\nIF[#1EQ3] GOTO[#1*100]\nM30"), [], "not taken");
	assert.deepEqual(blocked("#1=2\nGOTO[#1*50]\nN100\nM30"), []);
	configurationValues.set("kaijuNC.syntax.unresolvedGotos.enabled", false);
	try { assert.deepEqual(blocked("#1=2\nGOTO[#1*100]\nM30"), []); }
	finally { configurationValues.delete("kaijuNC.syntax.unresolvedGotos.enabled"); }
});

test("spaceless GOTO targets accept matching N labels", () => {
	const warnings = getDiagnostics(makeDocument("GOTO110\nN110"));

	assert.equal(warnings.length, 0);
});

test("loop markers glued to sequence numbers are matched, and aliases are not markers", () => {
	const messages = source => getDiagnostics(makeDocument(source)).map(warning => warning.message);
	assert.deepEqual(messages("#1=0.\nN5WHILE[#1LT3.]DO1\n#1=#1+1.\nN6END1\nM30"), []);
	const missingEnd = getDiagnostics(makeDocument("#1=0.\nN5WHILE[#1LT3.]DO1\n#1=#1+1.\nM30"));
	assert.equal(missingEnd.length, 1);
	assert.match(missingEnd[0].message, /WHILE DO1 has no matching END1/);
	assert.equal(missingEnd[0].range.start.character, 2, "highlight starts at WHILE, not at N5");
	const strayEnd = getDiagnostics(makeDocument("#1=0.\nN6END1\nM30"));
	assert.equal(strayEnd.length, 1);
	assert.match(strayEnd[0].message, /END1 has no matching WHILE DO1/);
	assert.deepEqual(messages("(#100 STOPWHILE)\n(#101 LEGEND1)\n#STOPWHILE=1.\n#LEGEND1=2.\nM30"), []);
});

// Every finding but orphan and unbound ones, as "line:marked text".
function getMarks(source) {
	return getDiagnostics(makeDocument(source)).filter(({ code }) => code !== "orphanMacro" && code !== "unboundGCode")
		.map(({ range }) => `${range.start.line}:${source.split("\n")[range.start.line].slice(range.start.character, range.end.character)}`);
}

test("a missing decimal is found with a space after the letter", () => {
	assert.deepEqual(getMarks("G0 X 100 Y -20\nG0 X [10+#1]"), ["0:X 100", "0:Y -20", "1:10"]);
	assert.deepEqual(getMarks("G0 X 100. Y .5\nG0 X -#1 Y [10.] (X 100)\nT1 M 6\nWHILE [#1 LT 5] DO 1\nEND 1"), []);
});

test("each block and each branch of a line is checked on its own", () => {
	assert.deepEqual(getDiagnostics(makeDocument([
		"IF [#1 EQ 1] THEN G00 X500. ELSE G00 X400.",
		"IF [#1 EQ 1] THEN G00 X1. ELSE G01 X2. F100.",
		"G0 X1. ; G1 X2. F100.",
		"G1 X5. F100. ; G0 X9."
	].join("\n"))).map(({ code }) => code).filter(code => ["duplicateAddress", "multipleMotionCodes", "rapidFeed"].includes(code)), []);
	assert.deepEqual(getMarks("IF [#1 EQ 1] THEN G0 X1. X2. ELSE G0 X3. F5.\nM8 ; G0 G1 X1. F1."), ["0:F5.", "0:X2.", "1:G0 G1", "1:G0 G1 X1. F1."]);
});

test("only an N that starts a block is a sequence number, and a / can come before it", () => {
	assert.deepEqual(getMarks("#1=1\nIF [#1 EQ 1] GOTO N20\nN10 G0 X1.\nN20 M30"), []);
	assert.deepEqual(getMarks("G0 X0.\nGOTO100\nG0 X1.\n/N100 G0 X2.\nGOTO200\n/2 N200 M30"), []);
	assert.deepEqual(getMarks("N50 G0 X1.\n/N50 G0 X2.\nN40 G0 X1. ; N40 X2.\nM30"), ["1:N50", "2:N40", "2:N40", "2:N40 X2."]);
	const trace = buildExecutionTrace(makeDocument("GOTO100\nM30\n/N100 G0 X2.\nM30"));
	assert.deepEqual([trace.status, trace.stopLine], ["ready", 3]);
});

test("N is a parameter number from G10 L50 or L52 to G11", () => {
	const source = "N10 G10 L52\nN1320 P1 R500.\nN1320 P2 R500.\nN1220 R1.\nN20 G11\nGOTO1320\nN30 M30";
	assert.deepEqual(getMarks(source), ["5:1320"]);
	assert.deepEqual(readProgramFlow(makeDocument(source)).labels.map(label => label.text), ["N10", "N20", "N30"]);
	assert.deepEqual(getMarks("G10L50\nN5R1.\nM30\nO2\nN9\nN5"), ["5:N5"], "it ends with the program");
	assert.deepEqual(getMarks("G10 L2 P1 X5.\nN9\nN5"), ["2:N5"], "a work offset has no such numbers");
});

test("a GOTO written against its sequence number is checked", () => {
	assert.deepEqual(getMarks("GOTO300\nN100GOTO200\nN300 M30"), ["1:200"]);
});

test("loops that overlap are flagged once, and each program closes its own", () => {
	assert.deepEqual(getMarks("WHILE [#1 LT 3] DO1\nWHILE [#2 LT 3] DO2\nEND1\nEND2\nM30"), ["2:END1"]);
	assert.match(getDiagnostics(makeDocument("DO1\nDO2\nEND1\nEND2")).find(({ code }) => !code).message, /END1 comes before END2, but DO2 starts inside DO1\. Loops can't overlap/);
	assert.deepEqual(getMarks("WHILE [#1 LT 3] DO1\nWHILE [#2 LT 3] DO2\nEND2\nWHILE [#2 LT 3] DO2\nEND2\nEND1\nM30"), []);
	assert.deepEqual(getMarks("WHILE [#1 LT 3] DO1\nWHILE [#2 LT 3] DO2\nEND1\nM30"), ["1:WHILE [#2 LT 3] DO2"], "a missing END is one mistake");
	assert.deepEqual(getMarks("O1\nWHILE [#1 LT 3] DO1\nM30\nO2\nEND1\nM99"), ["1:WHILE [#1 LT 3] DO1", "4:END1"]);
});

test("DO without WHILE repeats until a jump leaves it", async () => {
	const source = "#1=0\nN5 DO1\n#1=#1+1\nIF [#1 GT 3] GOTO10\nG0 X#1\nEND1\nN10 M30";
	assert.deepEqual(getMarks(source), []);
	const runs = [];
	const trace = buildExecutionTrace(makeDocument(source), { visitLine: lineNumber => runs.push(lineNumber) });
	assert.equal(trace.status, "ready");
	assert.equal(runs.filter(lineNumber => lineNumber === 4).length, 3);
	assert.deepEqual(readProgramFlow(makeDocument(source)).loops.map(loop => [loop.lineNumber, loop.endLine]), [[1, 5]]);
	assert.match((await decomposeDocument(makeDocument(source), { promptForUnknownMacros: false })).text, /\(\/flow L2: DO1\)/);
	const endless = buildExecutionTrace(makeDocument("#1=0\nDO1\n#1=#1+1\nEND1\nM30"));
	assert.equal(endless.status, "repeating");
	assert.match(endless.stop.message, /DO1 loop can never end/);
	assert.deepEqual(getMarks("/DO1\nM30\n#DO2=1.\n(DO3)").slice(-1), ["0:DO1"]);
});

test("text printed with DPRNT or BPRNT isn't checked as code", () => {
	assert.deepEqual(getMarks("POPEN\nDPRNT[X#1[53]*Y100**#2[20]]\nBPRNT [C** X#1[3] M#10[0]]\nPCLOS\nM30"), []);
	assert.deepEqual(getMarks("DPRNT[X#1[53]] #2=1.++[Y#1]\n(DPRNT[) #2=[Y#1]"), ["0:Y", "0:++", "1:Y"]);
});

test("where ; starts a comment, nothing after it is a jump, a loop or a macro", () => {
	const profile = { ...machineMode.GENERIC_MACHINE_PROFILE, id: "shop", label: "Shop", machineMode: "mill" };
	const source = "G0 X0. ; GOTO 200\n; WHILE [#1 LT 5] DO1\nM30 ; #100 is the depth";
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	try {
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...profile, semicolonMode: "comment" }]);
		assert.deepEqual(getDiagnostics(makeDocument(source)), []);
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...profile, semicolonMode: "endOfBlock" }]);
		assert.ok(getMarks(source).includes("0:200"));
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
});
