const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getPathStep } = require("../src/MetaExecutionTrace");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { analyzeVisionRange, analyzeChronobladeRange, createMotionCheck, estimateMotionAtLine, getMacroValueAtLine, getModalStateAtLine, getMotionCodeForGCode } = require("../src/MetaMotionEngine");

const MILL = { machineMode: "mill", gCodeDialectId: "fanucIso", defaultFeedMode: "perMinute", initialPosition: { x: 0, y: 0, z: 50 }, rapidRate: 10000 };
const LATHE = { ...MILL, machineMode: "latheDiameter", initialPosition: { x: 100, z: 50 } };
const movesOf = (source, options = MILL) => analyzeVisionRange(makeDocument(source), undefined, options).rows.filter(row => row.type === "motion");
const summary = (source, options) => movesOf(source, options).map(row => [row.instruction, row.motionCode]);

test.beforeEach(() => {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
});
test.afterEach(() => configurationValues.delete("kaijuNC.chronoblade.machineMode"));

test("G31 is a feed move for its own block only", () => {
	assert.deepEqual(summary("G0 X10.\nG31 Z-5. F100.\nZ20."), [["G0", 0], ["G31", 1], ["G0", 0]]);
	assert.deepEqual(summary("G2 X10. R5. F100.\nG31 Z-5.\nX20. R5."), [["G2", 2], ["G31", 1], ["G2", 2]]);
	assert.deepEqual(summary("G0 X80.\nG31 Z-5. F0.1\nX90.", LATHE), [["G0", 0], ["G31", 1], ["G0", 0]]);
	assert.deepEqual(summary("G0 X10.\nG91 G031 Z-5. F100."), [["G0", 0], ["G31", 1]]);
	assert.deepEqual(summary("G0 X10.\nG131 Z-5.\nG31.1 Z-6."), [["G0", 0], ["G0", 0], ["G0", 0]], "not other codes");
});

test("another motion code in a G31 block only counts after it", () => {
	for (const block of ["G1 G31 Z-5. F100.", "G31 G1 Z-5. F100."]) assert.deepEqual(summary(`G0 X10.\n${block}\nX0.`), [["G0", 0], ["G31", 1], ["G1", 1]], block);
	for (const block of ["G0 G31 Z-5. F100.", "G31 G0 Z-5. F100."]) assert.deepEqual(summary(`G1 X10. F50.\n${block}\nX0.`), [["G1", 1], ["G31", 1], ["G0", 0]], block);
});

test("G31 goes to its end, and is timed at its feed", () => {
	const [, skip] = movesOf("G0 X10.\nG31 Z-50. F100.");
	assert.equal(skip.end.z, -50);
	assert.match(skip.warnings.join(" "), /G31 stops where the probe touches/);
	const row = analyzeChronobladeRange(makeDocument("G0 X10.\nG31 Z-50. F100."), undefined, MILL).rows.find(item => item.instruction === "G31");
	assert.equal(row.timeSeconds, 60);
	assert.equal(row.rapid, false);
	assert.equal(movesOf("G54 G0 X0 Z0\nG31 X10. F100.\nG0 Z1.")[2].start.x, 10);
});

test("G31 with no axis word moves nothing, and a cycle is off after it", () => {
	assert.deepEqual(summary("G0 X10.\nG31\nG31 P1 F100."), [["G0", 0]]);
	const rows = movesOf("G0 X10. Z50.\nG81 X0. Y0. Z-5. R2. F100.\nG31 X20. F50.");
	assert.deepEqual([rows.at(-1).instruction, rows.at(-1).cycleId, rows.at(-1).end.x], ["G31", undefined, 20]);
});

test("Sense reads G31, and the mode stays what it was", () => {
	assert.equal(getMotionCodeForGCode("31", MILL), 1);
	const document = makeDocument("G0 X10.\nG31 Z-50. F100.\nG0 Z0.");
	const estimate = estimateMotionAtLine(document, 1, { code: 1 }, MILL);
	assert.deepEqual([estimate.motionWord, estimate.skip, estimate.end.z], ["G31", true, -50]);
	assert.equal(estimateMotionAtLine(document, 2, { code: 0 }, MILL).skip, undefined);
	assert.deepEqual(getModalStateAtLine(document, 1, MILL).modalGroups.find(group => group.key === "motion").code, "G00");
	const result = buildExecutionTrace(makeDocument("G1 X10. F100.\nG31 Z-5.\n#1=#4001\n#2=#5003\nG0 X0.\nG31 Z-6.\n#3=#4001\nG0 X#1 Y#2 Z#3"), { includeDecompositionData: true });
	assert.deepEqual(["#1", "#2", "#3"].map(macro => result.lineMacroHistories.get(`7:${macro}`).values[0]), [1, -5, 0]);
});

test("Alert doesn't need a feed on G31, but remembers one", () => {
	const missing = source => {
		const document = makeDocument(source);
		const check = createMotionCheck(document, MILL, { feed: true });
		source.split("\n").forEach((line, index) => check.visitLine(index, line));
		return check.finish().missingFeeds.map(item => item.lineNumber);
	};
	assert.deepEqual(missing("G0 X1.\nG31 Z-5."), []);
	assert.deepEqual(missing("G0 X1.\nG31 Z-5.\nG1 X2."), [2]);
	assert.deepEqual(missing("G0 X1.\nG31 Z-5. F100.\nG1 X2."), []);
});

test("a machine can bind the skip move to another code, or to none", () => {
	const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
	const codesOf = binding => {
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...base, id: "shop", label: "Shop", machineMode: "mill", bindings: { mill: { "motion.skip": binding } } }]);
		configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
		return machine.getMotionOptions(makeDocument(""));
	};
	try {
		assert.deepEqual(summary("G0 X10.\nG31 Z-5. F100.\nG331 Z-6.", { ...MILL, ...codesOf({ letter: "G", code: 331 }) }), [["G0", 0], ["G0", 0], ["G331", 1]]);
		assert.deepEqual(summary("G0 X10.\nG31 Z-5. F100.", { ...MILL, ...codesOf(null) }), [["G0", 0], ["G0", 0]]);
	} finally {
		configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
		configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
	}
});

const traceOf = (source, options = {}) => buildExecutionTrace(makeDocument(source), { includeDecompositionData: true, recordPath: true, ...options });
// The values a trace's last line reads.
const readsOf = (source, ...macros) => {
	const result = traceOf(`${source}\n${macros.map((macro, index) => `${"XYZ"[index]}${macro}`).join(" ")}`);
	return macros.map(macro => result.lineMacroHistories.get(`${source.split("\n").length}:${macro}`)?.values[0]);
};
const noteOf = (source, options) => movesOf(source, options).find(row => row.instruction === "G31").warnings.join(" ");

test("a touch in the comment is where G31 stops, and what #5061 and up read", () => {
	for (const comment of ["(TOUCH [@-3.2])", "(TOUCH {-3.2})", "({-3.2})", "([@-3.2])", "(TOP [mm] [@ -3.2 ])", "(A) (TOUCH {Z-3.2})", "(TOUCH [@[-3-0.2]])", "(TOUCH {[-3-0.2]} )"]) {
		const source = `G0 X10. Y0 Z50.\nG31 Z-10. F100. ${comment}\nG91 G0 Z5.`;
		const [, skip, after] = movesOf(source);
		assert.deepEqual([skip.end.z, after.start.z, after.end.z].map(value => Number(value.toFixed(6))), [-3.2, -3.2, 1.8], comment);
		assert.equal(skip.warnings.join(" "), "Stops at Z-3.2, the touch in the comment.", comment);
		assert.deepEqual(readsOf(source.replace("G91 G0 Z5.", "G4 P1"), "#5063"), [-3.2], comment);
	}
	const row = analyzeChronobladeRange(makeDocument("G0 Z50.\nG31 Z-50. F100. (TOUCH {0})"), undefined, MILL).rows.find(item => item.instruction === "G31");
	assert.equal(row.timeSeconds, 30, "timed to the touch");
});

test("the touch can be a macro or a sum", () => {
	const macro = "#26=-3.\nG0 Z50.\nG31 Z[#26-5.] F100. ";
	assert.deepEqual(readsOf(`${macro}(TOUCH [@#26])`, "#5063"), [-3]);
	assert.deepEqual(readsOf(`${macro}(TOUCH {#26+0.1})`, "#5063"), [-2.9]);
	assert.deepEqual(readsOf(`${macro}(TOUCH {Z-ABS[#26]})`, "#5063"), [-3]);
	const lines = traceOf(`${macro}(TOUCH [@#26+0.1])`).executionEntries.map(entry => entry.traceLine);
	assert.equal(lines[2], "G31 Z-8 F100. (TOUCH [@-2.9])", "the decomposed program has the number");
	assert.match(noteOf("G0 Z50.\nG31 Z-5. F100. (TOUCH [@#0])"), /stops where the probe touches/, "an empty macro gives no touch");
	const loop = "#1=0\nWHILE[#1LT3]DO1\nG0 Z50.\nG31 Z-10. F100. (TOUCH [@0-#1])\n#1=#1+1\n#[100+#1]=#5063\nEND1";
	assert.deepEqual(readsOf(loop, "#101", "#102", "#103"), [0, -1, -2]);
});

test("a touch that isn't on the move is a miss: #5061 and up read the end", () => {
	for (const value of ["-10.1", "51."]) {
		const source = `G0 X0 Z50.\nG31 Z-10. F100. (TOUCH {${value}})`;
		assert.equal(movesOf(source)[1].end.z, -10);
		assert.match(noteOf(source), /isn't on this move, so it goes to its end/);
		assert.deepEqual(readsOf(source, "#5063"), [-10]);
	}
	for (const value of ["-10.", "50."]) assert.match(noteOf(`G0 X0 Z50.\nG31 Z-10. F100. (TOUCH {${value}})`), /Stops at/, "either end is on it");
});

test("a move with two axes needs a letter, and stops on its line", () => {
	assert.match(noteOf("G0 X0 Y0\nG31 X100. Y50. F100. (TOUCH {20.})"), /more than one axis, so it needs a letter, as in \[@X5\.\]/);
	const source = "G0 X0 Y0\nG31 X100. Y50. F100. (TOUCH {X20.})";
	const { end } = movesOf(source)[1];
	assert.deepEqual([end.x, end.y], [20, 10]);
	assert.deepEqual(readsOf(source, "#5061", "#5062"), [20, 10]);
	assert.match(noteOf("G0 X0 Y0 Z0\nG31 X100. F100. (TOUCH {Z5.})"), /isn't on this move/);
});

test("an axis G31 doesn't command keeps its skip position", () => {
	// Mitsubishi 700/70, 13.5.6, example 2: #122 is N4's, as N7 has no Y.
	const source = "G90 G0 X0 Y0\nX0 Y-100.\nG31 X-150. Y-50. F80 (TOUCH {X-75.})\n#111=#5061\n#112=#5062\nG0 Y0\nG31 X0 F80 (TOUCH {X-25.})\n#121=#5061\n#122=#5062";
	assert.deepEqual(readsOf(source, "#111", "#112"), [-75, -75]);
	assert.deepEqual(readsOf(source, "#121", "#122"), [-25, -75]);
});

test("without a touch, the skip position is empty and assumed, not an old one", () => {
	const source = "G0 X0 Z50.\nG31 Z-10. F100. (TOUCH {-3.})\nG0 Z50.\nG31 Z-10.\nX#5063";
	const result = traceOf(source);
	assert.deepEqual([...result.assumptions.keys()], ["#5063"]);
	assert.equal(result.lineMacroHistories.get("4:#5063").values[0] ?? undefined, undefined);
	const header = traceOf("(#5063 [@12.500])\nG0 Z50.\nG31 Z-10.\nX#5063");
	assert.equal(header.lineMacroHistories.get("3:#5063").values[0], 12.5, "a header value still fills in");
	assert.deepEqual(readsOf("(#5063 [@12.500])\nG0 Z50.\nG31 Z-10. (TOUCH {-3.})", "#5063"), [-3], "but a touch comes first");
	assert.deepEqual([...traceOf("G0 Z50.\nG31 Z-10. (TOUCH {-3.})\nX#5063").assumptions.keys()], []);
});

test("G91 and a lathe's diameters: the touch is always the position in the work offset", () => {
	assert.deepEqual(movesOf("G90 G0 Z50.\nG91 G31 Z-60. F100. (TOUCH {-3.2})\nG90 G0 Z0")[1].end.z, -3.2);
	configurationValues.set("kaijuNC.chronoblade.machineMode", "latheDiameter");
	const source = "G0 X100. Z5.\nG31 U-60. F0.2 (TOUCH {X50.})";
	assert.equal(movesOf(source, LATHE)[1].end.x, 50);
	assert.deepEqual(readsOf(source, "#5061"), [50]);
});

test("only a G31 block's comment is a touch, and it must end the comment", () => {
	assert.equal(movesOf("G0 Z50.\nG1 Z-10. F100. (TOUCH {-3.2})")[1].end.z, -10);
	for (const comment of ["(TOUCH {-3.2} MM)", "(TOUCH -3.2)", "(PROBE {NOTE})", "(TOUCH {})", "(TOUCH [@])"]) {
		assert.match(noteOf(`G0 Z50.\nG31 Z-10. F100. ${comment}`), /stops where the probe touches/, comment);
	}
	assert.match(noteOf("G0 Z50.\nG31 Z-10. F100. (TOUCH {#nothing})"), /couldn't be resolved/);
	assert.match(noteOf("G0 Z50.\nG31 Z50. F100. (TOUCH {1.})"), /no distance/);
	const deleted = movesOf("G0 Z50.\n/G31 Z-10. F100. (TOUCH {-3.2})\nG0 Z0", { ...MILL, blockDelete: true });
	assert.deepEqual(deleted.map(row => row.end.z), [50, 0]);
	assert.equal(movesOf("G0 Z50.\nG31 Z-10. F100. ; (TOUCH {-3.2})", { ...MILL, semicolonMode: "comment" })[1].end.z, -10, "text after ; on that machine");
});

test("the touch reaches Sense, inline IF branches and a stand-in macro", () => {
	const document = makeDocument("G0 Z50.\nG31 Z-10. F100. (TOUCH {-3.2})\nG1 X#5063");
	assert.equal(estimateMotionAtLine(document, 1, { code: 1 }, MILL).end.z, -3.2);
	const path = buildExecutionTrace(document, { recordPath: true }).executionPath;
	assert.equal(getMacroValueAtLine(document, 2, "#5063", MILL, { path, step: 2, readStep: getPathStep }), -3.2);
	assert.deepEqual(readsOf("#1=1\nG0 Z50.\nIF[#1EQ1]THEN G31 Z-10. F100. (TOUCH {-3.2})", "#5063"), [-3.2]);

	const program = "O1\nG90 G0 X0 Y0 Z50.\nG65 P9811 Z-3.2\nG0 Z#137\nM30\nO9811\nG31 Z[#26-5.] F100. (TOUCH [@#26])\n#137=#5063\nM99";
	const result = traceOf(program);
	const rows = analyzeVisionRange(makeDocument(program), undefined, { ...MILL, executionTrace: result }).rows.filter(row => row.type === "motion");
	assert.deepEqual(rows.map(row => [row.instruction, row.end.z]), [["G0", 50], ["G31", -3.2], ["G0", -3.2]]);
	const { executionPath } = result;
	const step = executionPath.steps.findIndex((_, index) => getPathStep(executionPath, index).lineNumber === 6);
	assert.equal(estimateMotionAtLine(makeDocument(program), 6, { code: 1 }, MILL, { path: executionPath, step, readStep: getPathStep }).end.z, -3.2);
});

test("Decomposition writes the touch as a comment with its value, and it reads back the same", async () => {
	const source = "#26=-3.\nG0 Z50.\nN5 G31 Z[#26-5.] F100. (TOP [mm] {#26+0.1})\nG0 Z#5063\nG31 X[#26] (TOUCH [@X#26]) F50.";
	const { text } = await decomposeDocument(makeDocument(source), { promptForUnknownMacros: false });
	assert.match(text, /G31 Z-8\.0+ F100\.0+ \(TOUCH \[@-2\.9\]\)/);
	assert.match(text, /G31 X-3\.0+ F50\.0+ \(TOUCH \[@X-3\]\)/);
	assert.deepEqual(movesOf(text).map(row => row.end.z), [50, -2.9, -2.9, -2.9]);
	assert.doesNotMatch((await decomposeDocument(makeDocument("G31 Z-5. F100. (PROBE {NOTE})"), { promptForUnknownMacros: false })).text, /NOTE|@/);
});
