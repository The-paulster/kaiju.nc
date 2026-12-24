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
	const tools = options => getToolRanges(makeDocument("T1 M6\nG0 X1. ; T5 M6 is next"), options).map(range => range.tool);
	assert.deepEqual([tools({ ...MILL, semicolonMode: "comment" }), tools(MILL)], [["T1"], ["T1", "T5"]]);
});

test("as a comment, Sense takes no GOTO or assignment from it", () => {
	const { buildLabelReferenceDecorations } = require("../src/kaijuSense/nLabels");
	const { provideMacroDefinition } = require("../src/kaijuSense/macro");
	const document = makeDocument("N10 G1 X1. F100. ;was GOTO 10\nG0 X1. ;#2=4.\nG0 X#2");
	assert.equal(onMachine("endOfBlock", () => buildLabelReferenceDecorations(document)).length, 1);
	onMachine("comment", () => {
		assert.deepEqual(buildLabelReferenceDecorations(document), [], "also when only the machine changed");
		assert.equal(provideMacroDefinition(document, { line: 2, character: 5 }), undefined);
	});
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

test("the setting is validated, defaults to FANUC, and can be a comment", () => {
	const [normalized] = machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "plain", label: "Plain", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode: undefined }]);
	assert.equal(normalized.semicolonMode, "endOfBlock");
	assert.throws(() => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "bad", label: "Bad", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode: "maybe" }]), /semicolonMode/);
	assert.equal(machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "comments", label: "Comments", machineMode: "mill", gCodeDialectId: "fanucIso", semicolonMode: "comment" }])[0].semicolonMode, "comment");
	assert.equal(machine.makeMachineFromPreset("fanuc-mill", { existingIds: new Set() }).machine.semicolonMode, "endOfBlock", "FANUC presets keep the default");
});

const trace = require("../src/MetaExecutionTrace");
const { getToolRanges } = require("../src/MetaToolModel");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getAliasModeState, getUndefinedAliasOccurrences } = require("../src/kaijuAlias");
const { buildMacroAliasMap } = require("../src/MetaMacroEngine");
const { inspectOrphanMacros } = require("../src/MetaMacroInspection");

function tracedEnds(document) {
	const executionTrace = trace.getDetailedExecutionTrace(document, { includeExecutionEntries: true });
	return motion.analyzeVisionRange(document, undefined, { ...getVisionOptions(document), executionTrace }).rows
		.filter(row => row.end).map(row => row.end.x);
}

test("Trace: an M30 after ';' ends the program only when ';' ends the block", () => {
	const document = makeDocument("G17 G90 G94\nG0 X0 Y0 Z0\nG1 X10. F100. ; M30 was here\nG1 X20.\nM30", { uri: "semicolon-m30.nc" });
	const lines = () => trace.getDetailedExecutionTrace(document, { includeExecutionEntries: true }).executionEntries.map(entry => entry.lineNumber);
	onMachine("comment", () => {
		assert.deepEqual(lines(), [0, 1, 2, 3, 4]);
		assert.ok(tracedEnds(document).includes(20));
	});
	// Same document version: the cached trace must not survive the change.
	onMachine("endOfBlock", () => assert.deepEqual(lines(), [0, 1, 2]));
});

test("Trace: assignments, jumps, loops and conditionals after ';' don't run in a comment", () => {
	onMachine("comment", () => {
		const assigned = makeDocument("G17 G90 G94\nG0 X0 Y0 Z0\n#1=5 ; was #1=9\nG1 X#1 F100. ; X#1 pass\nM30", { uri: "semicolon-assign.nc" });
		const ends = tracedEnds(assigned);
		assert.ok(ends.includes(5) && !ends.includes(9));
		const entries = trace.buildExecutionTrace(assigned, { includeExecutionEntries: true }).executionEntries;
		assert.equal(entries[3].traceLine, "G1 X5 F100. ; X#1 pass", "the comment is shown as written");
		const flow = trace.buildExecutionTrace(makeDocument("; GOTO 10\n; WHILE [1 EQ 1] DO1\n; IF [1 EQ 1] THEN\nG0 X1.\n;N10 #3000=1\nM30"), { includeExecutionEntries: true });
		assert.equal(flow.status, "ready");
		assert.equal(flow.executionEntries.length, 6);
		assert.deepEqual(trace.buildConditionalStructures(makeDocument("; IF [1 EQ 1] THEN\nM30")).problems, []);
	});
});

test("header names, macro checks and tools skip the comment, and a name in it still counts", () => {
	const header = makeDocument("; WORK OFFSET G54 IS THE TOP\n(#100 = DEPTH [@5.])\n#101=2. ; (WIDTH)\nG0 X#100\nM30", { uri: "semicolon-header.nc" });
	const body = makeDocument("(#100 = DEPTH)\n#100=1.\nT1 M6\n; T9 M6 before\n#101=2. ; #102 was #100 or #old, G65 P1 A3.\nG0 X#101 Y#1 Z#depth\nM30\nO1\nM99", { uri: "semicolon-body.nc" });
	const read = () => [
		[...buildMacroAliasMap(header).keys()],
		tracedEnds(header),
		getToolRanges(body, machine.getMotionOptions(body)).map(range => range.tool),
		inspectOrphanMacros(body, { semicolonComments: machine.getSemicolonMode(body) === "comment" }).undefinedUses.map(item => item.macro),
		getUndefinedAliasOccurrences(body).map(use => use.text),
		getAliasModeState(body).numericOccurrences.map(use => use.lineNumber)
	];
	onMachine("comment", () => assert.deepEqual(read(), [["#DEPTH", "#100", "#WIDTH", "#101"], [5], ["T1"], ["#1"], [], [1]]));
	onMachine("endOfBlock", () => assert.deepEqual(read(), [[], [0], ["T1", "T9"], ["#102", "#OLD"], ["#old"], [1, 4]]));
});

test("Trace: changing the machine's ';' setting retraces the open program", async () => {
	const listeners = [];
	const { vscode } = require("./helpers");
	const document = makeDocument("#1=5 ; was #1=9\nM30", { uri: "semicolon-change.nc" });
	const settle = async () => {
		for (let tries = 0; tries < 400; tries++) {
			const state = trace.getExecutionTrace(document);
			if (state && state.status !== "running") return trace.getMacroHistory(state, 0, "#1");
			await new Promise(resolve => setTimeout(resolve, 10));
		}
		throw new Error("trace didn't finish");
	};
	const set = mode => {
		configurationValues.set("kaijuNC.trace.debounceMs", 50);
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...machine.GENERIC_MACHINE_PROFILE, id: "m", label: "M", machineMode: "mill", semicolonMode: mode }]);
		configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "m");
	};
	const saved = { window: vscode.window, workspace: vscode.workspace };
	const none = () => ({ dispose() {} });
	vscode.window = { ...saved.window, activeTextEditor: { document }, onDidChangeActiveTextEditor: none };
	vscode.workspace = { ...saved.workspace, textDocuments: [document], onDidOpenTextDocument: none, onDidChangeTextDocument: none, onDidCloseTextDocument: none, onDidSaveTextDocument: none, onDidChangeConfiguration: none };
	try {
		set("endOfBlock");
		trace.registerExecutionTrace({ subscriptions: listeners });
		const before = JSON.stringify(await settle());
		set("comment");
		machine.notifyMachineProfilesChanged();
		const after = JSON.stringify(await settle());
		assert.match(before, /9/);
		assert.match(after, /5/);
		assert.doesNotMatch(after, /9/);
	} finally {
		for (const listener of listeners) listener.dispose();
		Object.assign(vscode, saved);
		configurationValues.clear();
	}
});
