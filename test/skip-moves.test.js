const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange, analyzeChronobladeRange, createMotionCheck, estimateMotionAtLine, getModalStateAtLine, getMotionCodeForGCode } = require("../src/MetaMotionEngine");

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
