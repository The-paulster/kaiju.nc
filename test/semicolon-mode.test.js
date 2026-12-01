// What ";" means in the middle of a line is a machine setting: the end of a
// block (FANUC, Haas; the default) or the start of a comment (LinuxCNC, Mach).
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { maskSemicolonComment, findBlockSemicolon } = require("../src/MetaTextRanges");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", samples: 24, rapidRate: 1000 };
const SOURCE = "G17 G90 G94\nG0 X0 Y0 Z0\nG1 X10. F100. ; go to X50\nM30";

function onMachine(semicolonMode, run) {
	configurationValues.clear();
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...machine.GENERIC_MACHINE_PROFILE, id: "test-mill", label: "Test mill", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "test-mill");
	try {
		return run();
	} finally {
		configurationValues.clear();
	}
}

function diagnostics(source) {
	let warnings = [];
	updateDiagnostics(makeDocument(source), { set(uri, value) { warnings = value; }, delete() {} });
	return warnings;
}

test("text masking: ';' outside comments starts the masked tail, offsets kept", () => {
	assert.equal(maskSemicolonComment("G1 X10. ; go to X50"), "G1 X10.            ");
	assert.equal(maskSemicolonComment("G1 X10. (a;b) Y2."), "G1 X10. (a;b) Y2.", "a ';' inside a comment isn't one");
	assert.equal(findBlockSemicolon("G1 X10. (a;b) ; Y2."), 14);
	assert.equal(findBlockSemicolon("G1 X10."), -1);
});

test("as a comment (LinuxCNC), words after ';' never move the tool", () => {
	const row = motion.analyzeVisionRange(makeDocument(SOURCE), undefined, { ...MILL, semicolonMode: "comment" }).rows.find(candidate => candidate.type === "motion");
	assert.equal(row.end.x, 10);
	const status = motion.getModalStateAtLine(makeDocument("G0 X0 Y0 Z0 ; G91 here\nX1."), 1, { ...MILL, semicolonMode: "comment" });
	assert.equal(status.modalGroups.find(group => group.key === "distanceMode"), undefined, "a G91 in the comment isn't read");
});

test("as the end of a block (FANUC, the default), Alert says the rest is a second block", () => {
	const row = motion.analyzeVisionRange(makeDocument(SOURCE), undefined, MILL).rows.find(candidate => candidate.type === "motion");
	assert.equal(row.end.x, 50, "KAIJU still reads one block per line");
	onMachine("endOfBlock", () => {
		const notes = diagnostics(SOURCE).filter(warning => warning.code === "notSimulated");
		assert.equal(notes.length, 1);
		assert.match(notes[0].message, /second block on this machine/);
		assert.equal(notes[0].range.start.line, 2);
		assert.equal(diagnostics("G1 X10. F100.;\nG1 X10.;(comment)").filter(warning => warning.code === "notSimulated").length, 0, "a ';' at the end of a block is fine");
	});
});

test("Alert's checks skip the comment on a LinuxCNC-style machine", () => {
	onMachine("comment", () => {
		const warnings = diagnostics("G17 G90 G94\nG0 X0 Y0 Z0\nG1 X10. F100. ; X20 is the next pass\nM30");
		assert.deepEqual(warnings.map(warning => warning.code).filter(code => ["duplicateAddress", "notSimulated"].includes(code)), []);
		assert.ok(!warnings.some(warning => warning.range.start.line === 2 && /missing a decimal/.test(warning.message)), "X20 in the comment isn't asked for a decimal");
	});
});

test("the setting is validated, defaults to FANUC, and the LinuxCNC preset uses comments", () => {
	const [normalized] = machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "plain", label: "Plain", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode: undefined }]);
	assert.equal(normalized.semicolonMode, "endOfBlock");
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode: "maybe" }]), /semicolonMode/);
	assert.equal(machine.makeMachineFromPreset("linuxcnc-mill", { existingIds: new Set() }).machine.semicolonMode, "comment");
	assert.equal(machine.makeMachineFromPreset("fanuc-mill", { existingIds: new Set() }).machine.semicolonMode, "endOfBlock", "FANUC presets keep the default");
});
