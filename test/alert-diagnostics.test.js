const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machineMode = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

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
