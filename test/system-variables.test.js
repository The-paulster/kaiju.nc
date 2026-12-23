const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getAssumedMacros, getPathStep } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange, createMotionCheck, getMacroValueAtLine, estimateMotionAtLine } = require("../src/MetaMotionEngine");
const { makeTraceTooltip } = require("../src/kaijuTrace/statusBar");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MILL = { machineMode: "mill" };
const trace = source => buildExecutionTrace(makeDocument(source), { includeDecompositionData: true });
const linesRun = source => trace(source).executionEntries.map(entry => entry.lineNumber + 1);
// What each `#n=...` line of a program assigned, by macro.
const assigned = source => Object.fromEntries(trace(source).executionEntries.flatMap(entry => entry.assignments.map(item => [item.resolvedMacro, item.resolvedValue])));
const movesOf = (source, options = {}) => analyzeVisionRange(makeDocument(source), undefined, { ...MILL, ...options }).rows.filter(row => row.type === "motion");
const useMode = mode => configurationValues.set("kaijuNC.chronoblade.machineMode", mode);

test.beforeEach(() => {
	useMode("mill");
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
});
test.afterEach(() => {
	for (const name of ["kaijuNC.chronoblade.machineMode", "kaijuNC.machineProfiles.customProfiles", "kaijuNC.machineProfiles.defaultProfile"]) configurationValues.delete(name);
});

test("modal codes read as the code in effect before the block", () => {
	const source = [
		"O1", "#1=#4002", "#2=#4003", "#3=#4005", "#4=#4007", "#5=#4008", "#6=#4009", "#7=#4010", "#8=#4014",
		"N7 G1 G18 G91 G95 G20 G55 G41 D3 G43 H5 G99 X0 F12. S500 T9 M8",
		"#11=#4001", "#12=#4002", "#13=#4003", "#14=#4005", "#15=#4006", "#16=#4007", "#17=#4008", "#18=#4014", "#19=#4012", "#20=#4010",
		"#21=#4107", "#22=#4109", "#23=#4111", "#24=#4113", "#25=#4114", "#26=#4119", "#27=#4120",
		"G81 Z-1. R1.", "#28=#4009", "G80", "#29=#4009", "G90 G90 G90 #30=#4003", "M30"
	].join("\n");
	assert.deepEqual(assigned(source), {
		"#1": 17, "#2": 90, "#3": 94, "#4": 40, "#5": 49, "#6": 80, "#7": 98, "#8": 54,
		"#11": 1, "#12": 18, "#13": 91, "#14": 95, "#15": 20, "#16": 41, "#17": 43, "#18": 55, "#19": 55, "#20": 99,
		"#21": 3, "#22": 12, "#23": 5, "#24": 8, "#25": 7, "#26": 500, "#27": 9,
		"#28": 81, "#29": 80, "#30": 91
	});
	assert.equal(trace(source).status, "ready");
});

test("a macro program can save and restore the caller's modes", () => {
	const source = "O1\nG90 G17 G0 X0 Y0 Z10.\nG65 P9 X5.\nX20.\nM30\nO9\n#10=#4003\n#11=#4001\nG91 G1 X#24 F100\nX#24\nG#10 G#11\nM99";
	const result = trace(source);
	assert.equal(result.status, "ready");
	assert.deepEqual(movesOf(source, { executionTrace: result }).map(row => [row.instruction, row.end.x]), [["G1", 5], ["G1", 10], ["G0", 20]]);
	// The modes before G65 in the block apply first (Mitsubishi 700/70, section 13.5.6).
	assert.equal(assigned("O1\nG90 G1 X100. F1000\nG91 G65 P300 X100. Y100.\nM02\nO300\n#1=#4003\nM99")["#1"], 91);
});

test("positions are where the program last sent each axis", () => {
	const source = "O1\nG90 G0 X5. Y6. Z7.\n#1=#5001\n#2=#5002\n#3=#5043\nG91 X1. #4=#5001\n#5=#5041\nG81 G98 X1. Z-3. R-2. F50\n#6=#5003\nG80\nG28 Z0\n#7=#5001\n#8=#5003\nG90 G53 Y0\n#9=#5002\nG0 Z2.\n#11=#5003\nM30";
	const result = trace(source);
	assert.deepEqual(assigned(source), { "#1": 5, "#2": 6, "#3": 7, "#4": 5, "#5": 6, "#6": 7, "#7": 7, "#8": null, "#9": null, "#11": 2 }, "Z after G28 and Y after G53 depend on the offsets");
	assert.deepEqual(getAssumedMacros(result), { zero: [], empty: ["#5003", "#5002"] });
	// An axis sent to a macro KAIJU doesn't know, and one never sent anywhere.
	assert.deepEqual(assigned("O1\nG90 G0 X1. Z5.\nG0 X#500\n#1=#5001\n#2=#5003\n#3=#5002\nM30"), { "#1": null, "#2": 5, "#3": null });
	// Indirect, and by alias.
	assert.deepEqual(assigned("O1\nG0 X5. Y6. Z7.\n#1=1\nWHILE[#1LE3]DO1\n#[100+#1]=#[5000+#1]\n#1=#1+1\nEND1\nM30"), { "#1": 4, "#101": 5, "#102": 6, "#103": 7 });
	assert.equal(assigned("O1\n(#5001=XNOW)\nG0 X5.\n#1=#XNOW\nM30")["#1"], 5);
});

test("a position from machine coordinates needs the offsets", () => {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const source = "O1\nG90 G54 G0 X1.\nG53 Z0\n#1=#5003\nG55\n#2=#5001\nM30";
	assert.deepEqual(assigned(source), { "#1": null, "#2": null });
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...base, id: "shop", label: "Shop", machineMode: "mill", workOffsets: { G54: { x: -100, y: 0, z: -300 }, G55: { x: -150, y: 0, z: -300 } } }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
	assert.deepEqual(assigned(source), { "#1": 300, "#2": 51 });
});

test("conditions and loops follow the position", () => {
	assert.deepEqual(linesRun("O1\nG90 G0 Z3.\nG91\nWHILE[#5003GT0]DO1\nG1 Z-1. F50\nEND1\nM30"), [1, 2, 3, 4, 5, 6, 4, 5, 6, 4, 5, 6, 4, 7]);
	assert.deepEqual(linesRun("O1\nG90 G0 X0\nN1 G91 X1.\nIF[#5001LT3]GOTO1\nM30"), [1, 2, 3, 4, 3, 4, 3, 4, 5]);
	assert.deepEqual(linesRun("O1\nG91\nIF[#4003EQ91]GOTO9\nM30\nN9M30"), [1, 2, 3, 5]);
});

test("a system variable KAIJU doesn't know is empty, and says so", () => {
	const source = "O1\nG90 G1 X1. F9.\n#10=#4006\nG#10 G0 X2.\nG0 X#5061 Y3.\nM30";
	const result = trace(source);
	assert.equal(result.status, "assumed");
	assert.deepEqual(getAssumedMacros(result), { zero: [], empty: ["#4006", "#5061"] });
	assert.deepEqual(movesOf(source, { executionTrace: result }).map(row => [row.instruction, row.end.x, row.end.y]), [["G0", 2, undefined], ["G0", 2, 3]]);
	assert.match(makeTraceTooltip(result), /System variables KAIJU doesn't know, read as empty:\n#4006: L3\n#5061: L5/);
	assert.doesNotMatch(makeTraceTooltip(result), /zero/);
	assert.deepEqual(getAssumedMacros(trace("O1\n#1=#500+#5061\nM30")), { zero: ["#500"], empty: ["#5061"] });
	// A value from a header comment is used until KAIJU knows better.
	assert.deepEqual(assigned("O1\n(#5041 [@3.000])\n#1=#5041\nG90 G0 X7.\n#2=#5041\nM30"), { "#1": 3, "#2": 7 });
	assert.equal(trace("O1\n(#5041 [@3.000])\n#1=#5041\nM30").status, "ready");
	// After an extended work offset, neither the offset nor the position is known.
	assert.deepEqual(assigned("O1\nG90 G54 G0 X1.\nG54.1 P1\n#1=#4014\n#2=#5001\nG55 X2.\n#3=#4014\n#4=#5001\nM30"), { "#1": null, "#2": null, "#3": 55, "#4": 2 });
	assert.deepEqual(assigned("O1\nG90 G0 X5.\nG54.1 P1 X1.\nG54\n#1=#5001\nM30"), { "#1": null });
	// A step from a position that was never given.
	assert.deepEqual(assigned("O1\nG91 G0 Z5.\n#1=#5003\nG90 Z3.\nG91 Z1.\n#2=#5003\nM30"), { "#1": null, "#2": 4 });
	// Work offsets and other numbers are ordinary macros.
	assert.deepEqual(assigned("O1\n#5221=10.\n#1=#5221\n#2=#4000\nM30"), { "#5221": 10, "#1": 10, "#2": 0 });
});

test("a lathe's axes and groups are its own", () => {
	useMode("latheDiameter");
	assert.deepEqual(assigned("O1\nG96 S200 G99\nG0 X50. Z5.\n#1=#5001\n#2=#5002\n#3=#4002\n#4=#4005\n#5=#5003\nM30"), { "#1": 50, "#2": 5, "#3": 96, "#4": 99, "#5": null });
	const returned = trace("O1\nG0 X50. Z10.\nG28 U0. W0.\n#1=#5001\n#2=#5002\nM30");
	assert.equal(returned.status, "assumed");
	assert.deepEqual(getAssumedMacros(returned).empty, ["#5001", "#5002"]);
});

test("as written, and in Sense and Alert, they have the same values", () => {
	const source = "O1\nG90 G0 X5. Z30.\nG1 F100.\n#1=#5001+#4003\n#1=#1+1\nX#1\nM30";
	assert.deepEqual(movesOf(source).map(row => row.end.x), [96]);
	const document = makeDocument(source);
	const { executionPath } = buildExecutionTrace(document, { recordPath: true });
	const read = step => ({ path: executionPath, step, readStep: getPathStep });
	assert.equal(getMacroValueAtLine(document, 4, "#1", MILL, read(4)), 96);
	assert.equal(estimateMotionAtLine(document, 5, { code: 1 }, MILL, undefined), undefined);
	assert.equal(estimateMotionAtLine(makeDocument(source.replace("X#1", "G1 X#1")), 5, { code: 1 }, MILL).end.x, 96);
	// Alert works them out from its own state: one from an unknown macro stays unknown.
	const low = text => {
		const program = makeDocument(text);
		const check = createMotionCheck(program, { ...MILL, toolChangeZ: 20 }, { toolChanges: true });
		buildExecutionTrace(program, { visitLine: check.visitLine });
		return check.finish().lowToolChanges.map(item => item.z);
	};
	assert.deepEqual(low("G90 G0 Z30.\n#1=#5003-20.\nZ#1\nT1 M6\nM30"), [10]);
	assert.deepEqual(low("G90 G0 Z#500\n#1=#5003-20.\nG0 Z#1\nT1 M6\nM30"), []);
});

test("a program in another file can read them", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-system-"));
	try {
		fs.writeFileSync(path.join(folder, "O9.nc"), "O9\n#100=#5001\n#101=#4003\nM99\n");
		const file = path.join(folder, "main.nc");
		const document = makeDocument("O1\nG91 G0 X0\nG90 X5.\nG65 P9\nM30", { fsPath: file, fileName: file });
		const result = buildExecutionTrace(document, { includeDecompositionData: true });
		assert.equal(result.status, "ready");
		assert.deepEqual(result.executionEntries.flatMap(entry => entry.assignments.map(item => item.resolvedValue)), [5, 90]);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});

test("a blocked GOTO says which system variable wasn't known", () => {
	const document = makeDocument("O1\nGOTO[#5061+5]\nM30");
	let found = [];
	const result = buildExecutionTrace(document, {});
	assert.equal(result.stopReason, "error");
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	const blocked = found.find(item => item.code === "blockedGoto");
	assert.match(blocked.message, /KAIJU doesn't know #5061, so it read as empty\./);
});
