"use strict";

// What KAIJU can't read or doesn't follow in a block is said in Vision and in
// Chronoblade, never left out without a word.

const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { analyzeVisionRange, analyzeChronobladeRange, estimateMotionAtLine, findLetterOs } = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const stored = new Map();
machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });

const LATHE = "G18 G21 G99 G97 S1000 M3\nG0 X50. Z5.\n";
const MILL = "G21 G17 G90 G94 F100.\nG0 X0. Y0. Z5.\n";

function run(preset, block) {
	const [profile] = machine.normalizeMachineProfiles([machine.makeMachineFromPreset(preset).machine]);
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", profile.id);
	try {
		const document = makeDocument(`${preset === "fanuc-mill" ? MILL : LATHE}${block}\nG0 X60.`, { uri: `unread-${preset}-${block}.nc` });
		const options = getChronobladeOptions(document);
		let alerts = [];
		updateDiagnostics(document, { set: (uri, found) => { alerts = found; }, delete() {} });
		const pick = rows => rows.filter(row => row.lineNumber === 3);
		return {
			vision: pick(analyzeVisionRange(document, undefined, getVisionOptions(document)).rows),
			chronoblade: pick(analyzeChronobladeRange(document, undefined, options).rows),
			hover: code => estimateMotionAtLine(document, 2, { code }, options),
			alerts: alerts.filter(alert => alert.range.start.line === 2)
		};
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
}

function assertNoted(found, pattern, type) {
	for (const rows of [found.vision, found.chronoblade]) {
		assert.equal(rows.flatMap(row => row.warnings).filter(text => pattern.test(text)).length, 1, JSON.stringify(rows));
	}
	assert.equal(found.vision[0].type, type);
	if (type === "event") assert.ok(Number.isNaN(found.chronoblade[0].timeSeconds));
}

test("a block's unread or unfollowed words are noted once in each report", () => {
	for (const [preset, block, pattern, type] of [
		["fanuc-lathe-a", "G1 Z[-20. F0.2", /bracket after "Z"/, "event"],
		["fanuc-lathe-a", "G1 X40. Z-[#1+[2.] F0.2", /bracket after "Z-"/, "motion"],
		["fanuc-lathe-a", "G1 Z-2O. F0.2", /"Z-2O\." has the letter O/, "motion"],
		["fanuc-mill", "GO1 Z-5.", /"GO1" has the letter O/, "motion"],
		["fanuc-lathe-a", "Ｇ０１ Z-20. F0.2", /can't read "Ｇ０１"/, "motion"],
		["fanuc-lathe-a", "Ｇ０１　Ｚ－２０．", /can't read/, "event"],
		["fanuc-mill", "G1 Z\u22125.", /can't read "Z\u22125\."/, "event"],
		["fanuc-lathe-a", "G0 B45.", /B45\. isn't followed/, "event"],
		["fanuc-lathe-a", "B45.", /B45\. isn't followed/, "event"],
		["fanuc-lathe-a", "G1 Z-20. B45. F0.2", /B45\. isn't followed/, "motion"],
		["fanuc-lathe-a", "G0 A45.", /A45\. isn't followed/, "event"],
		["fanuc-lathe-a", "G1 Z-20. A45. F0.2", /A45\. isn't followed/, "motion"],
		["fanuc-mill", "G12 I10.", /doesn't know G12/, "event"],
		["fanuc-mill", "G12 X5. I10.", /doesn't know G12/, "motion"]
	]) assertNoted(run(preset, block), pattern, type);
});

test("the motion hover says the same", () => {
	assert.match(run("fanuc-lathe-a", "G1 Z-2O. F0.2").hover(1).warnings.join(), /letter O/);
	assert.match(run("fanuc-lathe-a", "G1 Z-20. B45. F0.2").hover(1).warnings.join(), /B45\. isn't followed/);
});

test("code KAIJU does read gets no note", () => {
	for (const [preset, block] of [
		["fanuc-lathe-a", "G1 Z-20. F0.2 (Ｇ０１ Z-2O. Z[ B45.)"], ["fanuc-lathe-a", "G1 Z[-20.+[2.*3.]] F0.2"],
		["fanuc-lathe-a", "M19 B90."], ["fanuc-lathe-a", "G65 P9010 B45."], ["fanuc-lathe-a", "DPRNT[Z-2O.]"],
		["fanuc-mill", "G0 B45."], ["fanuc-mill", "G4 X1."], ["fanuc-mill", "G187 P1"], ["fanuc-mill", "G234 H1"], ["fanuc-mill", "G1 X[1 XOR 2] F100."]
	]) {
		const found = run(preset, block);
		for (const rows of [found.vision, found.chronoblade]) {
			assert.doesNotMatch(rows.flatMap(row => row.warnings).join(), /letter O|isn't closed|can't read|isn't followed|doesn't know G/, block);
		}
	}
});

test("the letter O is found in numbers, not in words, names or program numbers", () => {
	const texts = line => findLetterOs(line).map(found => line.slice(found.start, found.end));
	assert.deepEqual(texts("GO1 X1O.Y2O. Z-O.5 S1OOO MO3"), ["GO1", "X1O.", "Y2O.", "Z-O.5", "S1OOO", "MO3"]);
	assert.deepEqual(texts("G9O X O."), ["G9O", "X O."]);
	assert.deepEqual(texts("X1O. X1O."), ["X1O.", "X1O."]);
	for (const line of ["GOTO100", "IF[#1EQ2]GOTO10", "GO TO 10", "O1000", "N10O1000", "M98O100", "WHILE[#1LT5]DO1", "#1=#2XOR#3",
		"SETVN 100[CO2,HO1]", "X#CO2", "X[ROUND[#1]]", "#1=#2 MOD 5", "POPEN", "TO DO SO.", "X1. AND SO ON", "T0101", "M98 P1000 L2"]) assert.deepEqual(texts(line), [], line);
});

test("Alert names the letter O, and still checks the word right after it", () => {
	const alone = run("fanuc-lathe-a", "G1 Z-2O. F0.2").alerts;
	assert.deepEqual(alone.map(alert => alert.message), ["\"Z-2O.\" has the letter O where a zero belongs."]);
	assert.equal(alone[0].range.start.character, 3);
	const packed = run("fanuc-lathe-a", "G1Z-2O.X100F0.2").alerts.map(alert => alert.message);
	assert.equal(packed.length, 2);
	assert.match(packed[1], /"X100" is missing a decimal point/);
});
