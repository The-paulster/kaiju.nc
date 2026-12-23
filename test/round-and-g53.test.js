const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { applyMachineMacroRules, evaluateNumericExpression, evaluateWordValue, getWordRounding } = require("../src/MetaMacroEngine");
const { buildExecutionTrace, getDetailedExecutionTrace, getPathStep } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange, analyzeChronobladeRange, estimateMotionAtLine } = require("../src/MetaMotionEngine");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { readProgram } = require("../src/kaijuCoil/reader");
const { renderMachineProfilesHtml } = require("../src/kaijuMachineMode/machineProfileEditor");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

// ROUND in a word: Haas's mill manual (2022), p. 278, and Hubbard's FANUC macro book,
// whose example is 1.63857 to 1.6386. G53: Mitsubishi's M800/M80 manual, section 20.3.
const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;
const useMachine = changes => {
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...base, id: "shop", label: "Shop", machineMode: "mill", ...changes }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "shop");
};
const optionsOf = (document, machineMode = "mill") => ({ ...machine.getMachineModeForDocument(document).motionOptions, machineMode, rapidRate: 6000 });
const alertsOf = document => {
	let found = [];
	updateDiagnostics(document, { set: (uri, values) => { found = values; }, delete() {} });
	return found.map(item => item.message);
};
// The ends of a program's moves, traced and as written.
const endsOf = (source, axis = "x", machineMode = "mill") => {
	const document = makeDocument(source), options = optionsOf(document, machineMode);
	const executionTrace = getDetailedExecutionTrace(document, { includePlaybackData: true });
	return [{ ...options, executionTrace }, options].map(each => analyzeVisionRange(document, undefined, each).rows
		.filter(row => row.type === "motion").map(row => Number(row.end[axis].toFixed(5))));
};

test.afterEach(() => {
	configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
	configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
});
test.beforeEach(() => machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } }));

test("ROUND in a word keeps the smallest input step, and a whole number elsewhere", () => {
	const values = rounding => applyMachineMacroRules(new Map([["#1", 1.63857], ["#2", -12.3456]]), { wordRounding: rounding });
	const [mm, inch, lathe] = [["inputStep", undefined, false], ["inputStep", "inch", false], ["inputStep", "mm", true]].map(args => values(getWordRounding(...args)));
	assert.equal(evaluateWordValue("X", "[ROUND[#1]]", inch), 1.6386);
	assert.equal(evaluateWordValue("X", "[ROUND[#1]]", mm), 1.639);
	assert.equal(evaluateWordValue("Z", "-[ROUND[#2]+ROUND[#2]]", mm), 24.692);
	assert.equal(evaluateWordValue("A", "[ROUND[#2]]", inch), -12.346, "an angle has three places in inch too");
	assert.deepEqual([evaluateWordValue("H", "[ROUND[#2]]", mm), evaluateWordValue("H", "[ROUND[#2]]", lathe)], [-12, -12.346], "H is an offset number on a mill");
	for (const letter of ["F", "S", "T", "P", "L", "D", "N", "M"]) assert.equal(evaluateWordValue(letter, "[ROUND[#1]]", mm), 2, letter);
	assert.equal(evaluateNumericExpression("ROUND[#1]", mm), 2, "in macro maths");
	assert.equal(evaluateWordValue("X", "#[ROUND[1.2]]", mm), 1.63857, "a macro number is maths");
	assert.equal(getWordRounding("wholeNumber", "mm", false), undefined);
	assert.equal(evaluateWordValue("X", "[ROUND[#2]]", values(undefined)), -12);
});

test("the machine's ROUND rule reaches every view of ROUND in a word", async () => {
	const source = "G21 G17 G90 G94 T1 M6\nG0 G43 H1 X0. Y0. Z5.\n#1=12.3456\n#2=ROUND[#1]\nG2 X[ROUND[#1]] Y0. I6.173 J0. F100.\nG1 X#2\nM30";
	const results = async () => {
		const document = makeDocument(source), options = optionsOf(document);
		const passive = buildExecutionTrace(document, { recordPath: true });
		const line = (await decomposeDocument(document, { promptForUnknownMacros: false })).text.split("\n").find(text => /G0?2 /.test(text));
		return {
			ends: endsOf(source),
			hover: estimateMotionAtLine(document, 4, { code: 2 }, options, { path: passive.executionPath, step: 4, readStep: getPathStep }).end.x,
			chronoblade: analyzeChronobladeRange(document, undefined, options).rows.filter(row => row.type === "motion").map(row => row.end.split(" ")[0]),
			trace: getDetailedExecutionTrace(document, { includePlaybackData: true }).executionEntries[4].traceLine.split(" ")[1],
			decomposed: line.split(" ")[1],
			coil: readProgram(document, 5, options).evaluate("ROUND[#1]"),
			arcAlarms: alertsOf(document).filter(message => /arc|radius/i.test(message)).length
		};
	};
	const fanuc = { ends: [[12.346, 12], [12.346, 12]], hover: 12.346, chronoblade: ["X12.346", "X12.000"], trace: "X12.346", decomposed: "X12.346", coil: 12.346, arcAlarms: 0 };
	assert.deepEqual(await results(), fanuc, "no machine chosen");
	useMachine({});
	assert.deepEqual(await results(), fanuc);
	useMachine({ roundInWords: "wholeNumber" });
	const { arcAlarms, ...mitsubishi } = await results();
	assert.deepEqual(mitsubishi, { ends: [[12, 12], [12, 12]], hover: 12, chronoblade: ["X12.000", "X12.000"], trace: "X12", decomposed: "X12.000", coil: 12 });
	assert.ok(arcAlarms > 0, "X12 isn't on the circle");
});

test("ROUND in a word of a looped line keeps its places on every pass", () => {
	const loop = "T1 M6\nG21 G17 G90 G94\n#1=12.3456\n#2=1\nWHILE[#2LE3]DO1\nG0 X0. Y0.\nG2 X[ROUND[#1]] Y0. I[#1/2] J0. F100.\n#1=#1+0.7\n#2=#2+1\nEND1\nM30";
	const wrong = loop.replace("I[#1/2]", "I6.173");
	assert.deepEqual(alertsOf(makeDocument(loop)).filter(message => /arc/i.test(message)), []);
	assert.match(alertsOf(makeDocument(wrong)).join(), /end radius 6\.873/, "X13.046 on the second pass");
});

test("ROUND in a lathe's C angle, an inch program and a drilling count", () => {
	assert.deepEqual(endsOf("G18 G90 G99\nG0 X20. Z5. C0.\n#1=12.3456\nG0 H[ROUND[#1]]", "c", "latheDiameter").map(ends => ends.at(-1)), [12.346, 12.346]);
	assert.deepEqual(endsOf("G20 G17 G90 G94\nG0 X0. Y0. Z1.\n#1=1.63857\nG0 X[ROUND[#1]]").map(ends => ends.at(-1)), [1.6386, 1.6386]);
	const holes = "G21 G17 G90 G94\nG0 X0. Y0. Z5.\n#1=2.6\nG91 G81 X10. Z-5. R0. K[ROUND[#1]] F100.\nG80\nG90 G0 Y1.";
	assert.deepEqual(endsOf(holes).map(ends => ends.at(-1)), [30, 30], "three holes, not 2.6");
});

test("ROUND in a macro call's arguments stays a whole number", async () => {
	const source = "O1\nG65 P9 X[ROUND[12.3456]]\nM30\nO9\nG0 X#24\nM99";
	const document = makeDocument(source);
	const { executionEntries } = getDetailedExecutionTrace(document, { includePlaybackData: true });
	assert.deepEqual([executionEntries[1].traceLine, executionEntries.find(entry => entry.lineNumber === 4).macroValues["#24"]], ["G65 P9 X12", 12]);
	const missing = makeDocument("G65 P777 X[ROUND[12.3456]]\nM30");
	assert.match((await decomposeDocument(missing, { promptForUnknownMacros: false })).text, /X12\.000/);
});

test("signed angles inside a word are the same traced and as written", () => {
	const source = "G21 G17 G90 G94\nG0 X0. Y0.\n#1=0.5\nG0 X[ASIN[-#1]]";
	useMachine({});
	assert.deepEqual(endsOf(source).map(ends => ends.at(-1)), [330, 330]);
	useMachine({ signedAngles: true });
	assert.deepEqual(endsOf(source).map(ends => ends.at(-1)), [-30, -30]);
});

test("a G53 without a motion code is a rapid on FANUC and what is on for Mitsubishi", () => {
	const report = block => {
		const document = makeDocument(`G21 G17 G90 G94\nG0 X0. Y0. Z5.\n${block}`), options = optionsOf(document);
		const [vision, chronoblade] = [analyzeVisionRange, analyzeChronobladeRange].map(analyze => analyze(document, undefined, options).rows.filter(row => row.type === "motion" && row.lineNumber > 3));
		assert.deepEqual(vision.map(row => row.timeSeconds), chronoblade.map(row => row.timeSeconds), block);
		return chronoblade.map(row => [row.instruction, Number(row.timeSeconds.toFixed(6))]);
	};
	const cutting = "G1 X10. F100.\nG53 Z105.", arc = "G2 X10. Y0. R5. F100.\nG53 Z105.\nG1 X20.", rapid = "G0 X10. F100.\nG53 Z105.", own = "G1 X10. F100.\nG53 G0 Z105.";
	useMachine({});
	assert.deepEqual([cutting, arc, rapid, own].map(report), [[["G0", 1]], [["G0", 1], ["G1", 6]], [["G0", 1]], [["G0", 1]]]);
	useMachine({ roundInWords: "wholeNumber" });
	assert.deepEqual(report(cutting), [["G0", 1]], "the ROUND rule doesn't change it");
	useMachine({ g53Motion: "modal" });
	assert.deepEqual([cutting, arc, rapid, own].map(report), [[["G1", 60]], [["G1", 60], ["G1", 6]], [["G0", 1]], [["G0", 1]]], "at the cutting feed after an arc, not on one");
});

test("ROUND and G53 follow FANUC unless the machine says otherwise, each by itself", () => {
	const normalize = changes => machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", ...changes }])[0];
	const read = changes => { const { roundInWords, g53Motion } = normalize(changes); return [roundInWords, g53Motion]; };
	assert.deepEqual(read({ roundInWords: undefined, g53Motion: undefined }), ["inputStep", "rapid"]);
	assert.deepEqual(read({ roundInWords: "wholeNumber" }), ["wholeNumber", "rapid"]);
	assert.deepEqual(read({ g53Motion: "modal" }), ["inputStep", "modal"]);
	assert.throws(() => normalize({ roundInWords: "haas" }), /valid roundInWords/);
	assert.throws(() => normalize({ g53Motion: true }), /valid g53Motion/);
	const schema = require("../package.json").contributes.configuration;
	const { properties } = (Array.isArray(schema) ? schema : [schema]).map(part => part.properties["kaijuNC.machineProfiles.customProfiles"]).find(Boolean).items;
	const html = renderMachineProfilesHtml({ profiles: [normalize({})], dialects: [], currentId: "shop", defaultId: "shop", scope: "User" });
	for (const key of ["roundInWords", "g53Motion"]) {
		const offered = [...html.match(new RegExp(`<select id="${key}"[^]*?</select>`))[0].matchAll(/<option value="(\w+)"/g)].map(match => match[1]);
		assert.deepEqual(offered, properties[key].enum);
		assert.match(html, new RegExp(`const keys = \\[[^\\]]*'${key}'`));
	}
});
