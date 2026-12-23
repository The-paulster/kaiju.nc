// The lathe's canned cycles: what their moves are, how the shape of G70 to G73 is read, and
// what the tool, the modes and the checks are like after them.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { GENERIC_MACHINE_PROFILE } = require("../src/MetaMachineMode");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
const { getMachinePresets } = require("../src/MetaMachinePresets");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");
require("../src/MetaCycleMacro");

function optionsOf(id) {
	const { machine } = getMachinePresets().find(item => item.preset.id === id);
	return { machineMode: "latheDiameter", xAxisMode: "diameter", defaultFeedMode: "perRev", rapidRate: 6000,
		gCodeDialectId: dialect.compileMachineCodes(machine.gCodeDialectId, machine.bindings, machine.label).profile.id };
}
const preset = getMachinePresets().find(item => item.preset.id === "fanuc-lathe-a").machine;
const lathe = optionsOf("fanuc-lathe-a");

const round = value => Number(value.toFixed(3)) + 0;
const show = row => `${row.instruction} X${round(row.end.x)} Z${round(row.end.z)}`;

function run(source, { trace = false, options = lathe } = {}) {
	const document = makeDocument(source);
	const used = trace ? { ...options, executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true, motionOptions: options }) } : options;
	const vision = motion.analyzeVisionRange(document, undefined, used);
	const time = motion.analyzeChronobladeRange(document, undefined, used);
	const line = number => vision.rows.filter(row => row.lineNumber === number && row.type === "motion").map(show);
	return { document, rows: vision.rows, time, line, warnings: [...new Set(vision.rows.flatMap(row => row.warnings || []))], notSimulated: vision.rows.filter(row => row.notSimulated) };
}

// As written and in Trace, which must agree.
function runBoth(source, settings) {
	const written = run(source, settings), traced = run(source, { ...settings, trace: true });
	assert.deepEqual(traced.rows.filter(row => row.type === "motion").map(show), written.rows.filter(row => row.type === "motion").map(show), "Trace makes the same moves");
	assert.equal(traced.time.summary.totalTimeSeconds, written.time.summary.totalTimeSeconds);
	return written;
}

const HEAD = "G21 G18 G99\nG97 S1000 M3\n";
const ROUGH = `${HEAD}G0 X60. Z2.\nG71 U4. R1.\nG71 P10 Q20 U1. W0.2 F0.3\nN10 G0 X20.\nG1 Z-10. F0.1\nX40. Z-20.\nZ-30.\nN20 X60.\nG70 P10 Q20\nG0 X100.`;

test("G71 cuts layers, pulls away at 45 degrees, follows the shape and comes back", () => {
	const { line, time, notSimulated } = runBoth(ROUGH);
	assert.deepEqual(notSimulated, []);
	assert.equal(time.summary.unknownTimeRows, 0);
	assert.deepEqual(line(5), [
		// To the start, moved by the stock: X by U, Z by W.
		"G0 X61 Z2.2",
		"G0 X53 Z2.2", "G1 X53 Z-29.8", "G1 X55 Z-28.8", "G0 X55 Z2.2",
		"G0 X45 Z2.2", "G1 X45 Z-29.8", "G1 X47 Z-28.8", "G0 X47 Z2.2",
		"G0 X37 Z2.2", "G1 X37 Z-17.8", "G1 X39 Z-16.8", "G0 X39 Z2.2",
		"G0 X29 Z2.2", "G1 X29 Z-13.8", "G1 X31 Z-12.8", "G0 X31 Z2.2",
		// What is left is less than the depth of cut.
		"G0 X21 Z2.2", "G1 X21 Z-9.8", "G1 X23 Z-8.8", "G0 X23 Z2.2",
		"G0 X21 Z2.2", "G1 X21 Z-9.8", "G1 X41 Z-19.8", "G1 X41 Z-29.8", "G1 X61 Z-29.8",
		"G0 X60 Z-29.8", "G0 X60 Z2"
	]);
	assert.deepEqual([6, 7, 8, 9, 10].flatMap(line), [], "the shape's own lines aren't moves");
	assert.deepEqual(line(11), ["G0 X20 Z2", "G1 X20 Z-10", "G1 X40 Z-20", "G1 X40 Z-30", "G1 X60 Z-30", "G0 X60 Z2"]);
	assert.deepEqual(line(12), ["G0 X100 Z2"]);
});

test("a finishing pass uses the shape's feeds, and roughing its own", () => {
	const feeds = (rows, number) => [...new Set(rows.filter(row => row.lineNumber === number && /^G[123]/.test(row.instruction)).map(row => row.feed))];
	const { time } = run(ROUGH);
	assert.deepEqual(feeds(time.rows, 5), [0.3]);
	assert.deepEqual(feeds(time.rows, 11), [0.1]);
	const css = run(ROUGH.replace("G1 Z-10. F0.1", "G96 S200 G1 Z-10. F0.1"));
	assert.ok(css.time.rows.some(row => row.lineNumber === 11 && row.spindle.includes("G96")), "and its speed");
	assert.ok(!css.time.rows.some(row => row.lineNumber === 5 && row.spindle.includes("G96")));
});

test("G71 clears one hollow to its bottom before the next, and only when the shape says both X and Z", () => {
	const hollow = first => `${HEAD}G0 X60. Z2.\nG71 U3. R0.5\nG71 P10 Q20 F0.3\nN10 G0 ${first}\nG1 Z-5.\nX40. Z-10.\nZ-20.\nX50. Z-25.\nZ-30.\nX36.\nZ-40.\nN20 X60.`;
	const { line } = runBoth(hollow("X50. W0"));
	const cuts = line(5).slice(0, -6).filter(move => move.startsWith("G1"));
	assert.deepEqual(cuts.slice(0, 2), ["G1 X54 Z-40", "G1 X60 Z-40"], "along, then up the shape");
	const deepest = place => line(5).findIndex(move => move === place);
	assert.ok(deepest("G1 X40 Z-20") > 0 && deepest("G1 X40 Z-20") < deepest("G1 X48 Z-40"), "the near hollow is done first");
	// The tool never crosses the ridge between them below its top.
	const rapids = line(5).filter(move => move.startsWith("G0") && !move.includes("Z2"));
	assert.ok(rapids.every(move => Number(/X([\d.]+)/.exec(move)[1]) >= 42), rapids.join());
	const refused = run(hollow("X50."));
	assert.match(refused.notSimulated[0].warnings.join(), /The shape has a hollow, at Z-5\. Give both X and Z in its first line/);
	assert.deepEqual(refused.line(5), []);
});

test("inside work and cuts away from the chuck are the same the other way round", () => {
	const inside = runBoth(`${HEAD}G0 X20. Z2.\nG71 U4. R1.\nG71 P10 Q20 U-1. W0.2 F0.3\nN10 G0 X50.\nG1 Z-10.\nX30. Z-20.\nN20 X20.`);
	assert.deepEqual(inside.line(5).slice(0, 5), ["G0 X19 Z2.2", "G0 X27 Z2.2", "G1 X27 Z-19.8", "G1 X25 Z-18.8", "G0 X25 Z2.2"]);
	const away = runBoth(`${HEAD}G0 X60. Z-42.\nG71 U4. R1.\nG71 P10 Q20 F0.3\nN10 G0 X40.\nG1 Z-20.\nN20 X60.`);
	assert.deepEqual(away.line(5).slice(0, 4), ["G0 X52 Z-42", "G1 X52 Z-20", "G1 X54 Z-21", "G0 X54 Z-42"]);
});

test("a layer that lands on a flat of the shape goes on along it", () => {
	const along = shape => run(`${HEAD}G0 X60. Z2.\nG71 U5. R1.\nG71 P10 Q20 U0 W0 F0.3\n${shape}`).line(5)
		.filter((move, index, moves) => move.startsWith("G1") && moves[index - 1]?.split(" ")[1] === move.split(" ")[1]);
	assert.deepEqual(along("N10 G0 X20.\nG1 Z-10.\nX40.\nZ-30.\nN20 X60.").slice(0, 4), ["G1 X50 Z-30", "G1 X40 Z-30", "G1 X30 Z-10", "G1 X20 Z-10"]);
	// On both sides of a hollow too.
	assert.deepEqual(along("N10 G0 X40. W0\nG1 Z-10.\nX20. Z-15.\nZ-20.\nX40. Z-25.\nZ-40.\nN20 X60.").slice(0, 4), ["G1 X50 Z-40", "G1 X40 Z-40", "G1 X30 Z-22.5", "G1 X20 Z-20"]);
});

test("Mitsubishi's G71 starts above the shape, takes the stock's side from it, and has H for hollows", () => {
	const options = optionsOf("mitsubishi-lathe-2");
	const HOLLOW = "N10 G0 X40. Z2.\nG1 Z-10.\nX30. Z-12.\nZ-18.\nX40. Z-20.\nZ-40.\nN20 X60.";
	// The signs of U and W are the wrong way round on purpose.
	const cut = h => runBoth(`${HEAD}G0 X62. Z5.\nG71 U5. R1. ${h}\nG71 P10 Q20 U-1. W-0.2 F0.3\n${HOLLOW}`, { options }).line(5);
	assert.deepEqual(cut("H0"), [
		"G0 X61 Z2.2",
		"G0 X51 Z2.2", "G1 X51 Z-39.8", "G1 X53 Z-38.8", "G0 X53 Z2.2",
		"G0 X41 Z2.2", "G1 X41 Z-39.8", "G1 X43 Z-38.8", "G0 X43 Z2.2",
		// The last pass cuts the hollow in one go.
		"G0 X41 Z2.2", "G1 X41 Z-9.8", "G1 X31 Z-11.8", "G1 X31 Z-17.8", "G1 X41 Z-19.8", "G1 X41 Z-39.8", "G1 X61 Z-39.8",
		"G0 X62 Z5"
	]);
	assert.deepEqual(cut("H1"), [
		"G0 X61 Z2.2",
		"G0 X51 Z2.2", "G1 X51 Z-39.8", "G1 X61 Z-39.8", "G1 X61 Z-38.8", "G0 X61 Z2.2",
		"G0 X41 Z2.2", "G1 X41 Z-39.8", "G1 X51 Z-39.8", "G1 X51 Z-38.8", "G0 X53 Z-38.8", "G0 X53 Z2.2",
		"G0 X55 Z2.2", "G0 X55 Z-9.8", "G0 X43 Z-9.8", "G1 X41 Z-9.8", "G1 X31 Z-11.8", "G1 X31 Z-17.8", "G1 X41 Z-19.8", "G1 X41 Z-18.8", "G0 X43 Z-18.8",
		"G0 X61 Z-18.8", "G0 X62 Z5"
	]);
	const inside = run(`${HEAD}G0 X18. Z2.\nG71 U5. R1.\nG71 P10 Q20 U1. W0.2 F0.3\nN10 G0 X40.\nG1 Z-20.\nN20 X20.`, { options }).line(5);
	assert.deepEqual(inside.slice(0, 5), ["G0 X19 Z2.2", "G0 X29 Z2.2", "G1 X29 Z-19.8", "G1 X27 Z-18.8", "G0 X27 Z2.2"]);
	// A FANUC lathe has no H there, and says so.
	assert.match(run(ROUGH.replace("R1.", "R1. H1")).notSimulated[0].warnings.join(), /H isn't a word rough_cycle_fanuc reads in its first line/);
});

test("arcs and corners in the shape are cut as arcs", () => {
	const { line, rows } = runBoth(`${HEAD}G0 X60. Z2.\nG71 U5. R1.\nG71 P10 Q20 F0.3\nN10 G0 X20.\nG1 Z-10. ,R2.\nX40.\nG2 X60. Z-20. R10.\nN20 G1 X62.\nG70 P10 Q20`);
	assert.deepEqual(line(11), ["G0 X20 Z2", "G1 X20 Z-8", "G2 X24 Z-10", "G1 X40 Z-10", "G2 X60 Z-20", "G1 X62 Z-20", "G0 X60 Z2"]);
	assert.ok(rows.filter(row => row.cycleId).every(row => !/arc/i.test(row.warnings.join())), "every arc fits");
});

test("the shape can use macros, and can be in a subprogram with its cycle", () => {
	const macros = ROUGH.replace("G21", "#1=20.\nG21").replace("N10 G0 X20.", "N10 G0 X#1").replace("X40. Z-20.", "X[#1*2] W-10.");
	assert.deepEqual(runBoth(macros).line(12), run(ROUGH).line(11));
	const called = `${HEAD}G0 X60. Z2.\nM98 P2000\nG0 X100.\nM30\nO2000\nG71 U4. R1.\nG71 P10 Q20 U1. W0.2 F0.3\nN10 G0 X20.\nG1 Z-10. F0.1\nN20 X60.\nG70 P10 Q20\nM99`;
	const { line, notSimulated } = run(called, { trace: true });
	assert.deepEqual(notSimulated, []);
	assert.equal(line(13).at(-1), "G0 X60 Z2");
	assert.deepEqual(line(5), ["G0 X100 Z2"]);
});

test("a shape that can't be followed says why, and its lines are drawn again", () => {
	const missing = run(ROUGH.replace("Q20 U1.", "Q21 U1."));
	assert.match(missing.notSimulated[0].warnings.join(), /N21, the last line of the shape, isn't after N10/);
	assert.ok(missing.line(8).length, "without its end KAIJU can't tell which lines are the shape");
	const back = run(ROUGH.replace("Z-30.", "Z-15."));
	assert.match(back.notSimulated[0].warnings.join(), /goes back along Z, at Z-20\. The control would alarm/);
	assert.match(run(ROUGH.replace("N10 G0 X20.", "N10 G0 Z1.")).notSimulated[0].warnings.join(), /first line of the shape must move X/);
	assert.match(run(ROUGH.replace("G71 U4. R1.\n", "")).notSimulated[0].warnings.join(), /NEEDS ITS FIRST LINE/);
	// The tool is still where the cycle would have left it.
	assert.deepEqual(back.line(12), ["G0 X100 Z2"]);
});

test("hovering, the bottom bar and the arc check still work on the shape's lines", () => {
	const source = `${HEAD}G0 X60. Z2.\nG71 U4. R1.\nG71 P10 Q20 F0.3\nN10 G0 X20.\nG1 Z-10. F0.1\nG2 X40. Z-12. R3.\nN20 G1 X60.\nX62.`;
	const document = makeDocument(source);
	const estimate = motion.estimateMotionAtLine(document, 6, { code: 1 }, lathe);
	assert.deepEqual([estimate.start.x, estimate.start.z, estimate.end.z], [20, 2, -10]);
	const check = motion.createMotionCheck(document, lathe);
	document.getText().split("\n").forEach((text, line) => check.visitLine(line, text));
	const { arcs } = check.finish();
	assert.equal(arcs.get(7).validation.valid, false, "an arc that doesn't fit is still found");
	// After the shape the modes are the ones from before it: G0, not the shape's G1.
	const motionCode = line => motion.getModalStateAtLine(document, line, lathe).modalGroups.find(group => group.key === "motion").code;
	assert.deepEqual([motionCode(4), motionCode(6), motionCode(9)], ["G00", "G01", "G00"]);
	assert.deepEqual(motion.getProgramStateAtLine(document, 9, lathe).position.x, 60, "and the tool is at the cycle's start");
});

const PART = `
%
O1000 (TURNED PART)
G21 G18 G99 G40 G80
G50 S2500
T0101 (OD ROUGH)
G96 S200 M3
G0 X62. Z2. M8
G71 U2. R0.5
G71 P100 Q200 U0.4 W0.1 F0.25
N100 G0 G42 X20.
G1 Z-20. F0.1
G2 X30. Z-25. R5.
G1 X40. Z-30.
N200 G40 X62.
G0 X100. Z100.
T0202 (OD FINISH)
G96 S250 M3
G0 X62. Z2.
G70 P100 Q200
G0 X100. Z100.
T0303 (GROOVE)
G97 S600 M3
G0 X42. Z-40.
G75 R0.5
G75 X30. Z-46. P2000 Q2500 F0.08
G0 X100. Z100.
T0404 (THREAD)
G97 S800 M3
G0 X24. Z5.
G76 P010060 Q100 R0.05
G76 X18.16 Z-15. P920 Q300 F1.5
G0 X100. Z100.
T0505 (DRILL)
G97 S1000 M3
G0 X0. Z5.
G83 Z-30. R-3. Q8000 F0.1
G80
G0 X100. Z100. M9
M30
%`.trim();

test("a whole turned part is timed, and Alert and Decomposition leave its cycles alone", async t => {
	const { time, notSimulated } = runBoth(PART);
	assert.deepEqual(notSimulated, []);
	assert.equal(time.summary.unknownTimeRows, 0);
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...GENERIC_MACHINE_PROFILE, ...preset, id: "turn", label: "Turn", warnLatheSpindleStopped: true, requireCssLimit: true, spindleWarningRpm: 2600, maxCuttingFeed: 2000 }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "turn");
	t.after(() => configurationValues.clear());
	const alerts = text => {
		let found;
		updateDiagnostics(makeDocument(text), { set(uri, values) { found = values; }, delete() {} });
		return found.map(({ code, message, range }) => `${code || message} ${range.start.line + 1}`);
	};
	assert.deepEqual(alerts(PART), []);
	// A first line cuts nothing, so only the second one needs a feed.
	assert.deepEqual(alerts(PART.replace(" F0.25", "")), ["missingFeed 9"]);
	assert.deepEqual(alerts(PART.replace("G97 S600 M3", "M5")), ["spindleStopped 25"]);
	assert.match(alerts(PART.replace("X30. Z-25. R5.", "X30. Z-25. R2.")).join(), /arc.* 12$/i, "the shape's arcs are checked");
	const { decompositionLines } = await decomposeDocument(makeDocument(PART), { promptForUnknownMacros: false });
	const written = decompositionLines.map(entry => entry.line);
	for (const line of ["G71 P100 Q200 U0.400 W0.100 F0.250", "N100 G00 G42 X20.000", "N200 G40 X62.000", "G70 P100 Q200", "G76 X18.160 Z-15.000 P920 Q300 F1.500"]) assert.ok(written.includes(line), line);
	// So the unrolled program makes the same moves.
	const cuts = text => run(text).rows.filter(row => row.type === "motion").map(show);
	assert.deepEqual(cuts(written.join("\n")), cuts(PART));
});

test("one part written for FANUC's code systems A, B and C makes the same moves", () => {
	const part = PART.replace("G0 X100. Z100. M9", "G0 X62. Z2.\nG90 X56. Z-10. R-1. F0.2\nX52.\nG92 X50. Z-10. F1.5\nG94 X30. Z-1. F0.2\nG0 X50.\nG32 Z-20. F2.\nG0 X100. Z100. M9");
	const systems = {
		"fanuc-lathe-b": { 99: 95, 98: 94, 50: 92, 32: 33, 90: 77, 92: 78, 94: 79 },
		"fanuc-lathe-c": { 99: 95, 98: 94, 50: 92, 32: 33, 20: 70, 21: 71, 70: 72, 71: 73, 72: 74, 73: 75, 74: 76, 75: 77, 76: 78, 90: 20, 92: 21, 94: 24 }
	};
	const expected = run(part);
	assert.deepEqual(expected.notSimulated, []);
	for (const [id, codes] of Object.entries(systems)) {
		const { rows, time, notSimulated } = runBoth(part.replace(/G(\d+)/g, (word, code) => `G${codes[Number(code)] ?? code}`), { options: optionsOf(id) });
		assert.deepEqual(notSimulated, [], id);
		// They call a thread cut G33.
		assert.deepEqual(rows.filter(row => row.type === "motion").map(row => show(row).replace("G33", "G32")), expected.rows.filter(row => row.type === "motion").map(show), id);
		assert.ok(Math.abs(time.summary.totalTimeSeconds - expected.time.summary.totalTimeSeconds) < 1e-6, `${id} takes as long`);
	}
});

test("systems B and C have G91 passes, and G98 or G99 heights between holes", () => {
	const options = optionsOf("fanuc-lathe-b");
	const passes = runBoth("G21 G18 G95 G97 S1000 M3\nG90 G0 X60. Z2.\nG91 G77 X-8. Z-66. F0.4\nX-16.\nG90 G0 X100.", { options });
	assert.deepEqual([passes.line(3)[1], passes.line(4)[1], passes.line(5)[0]], ["G1 X52 Z-64", "G1 X44 Z-64", "G0 X100 Z2"]);
	const holes = height => runBoth(`G21 G18 G94 G97 S1000 M13\nG90 G0 X40. Z10.\n${height} G83 Z-5. R-8. F100.\nX20.\nG80`, { options }).line(3).at(-1);
	assert.deepEqual([holes("G98"), holes("G99")], ["G0 X40 Z10", "G0 X40 Z2"]);
});

test("a later N10 isn't part of an earlier shape", () => {
	const { line } = run(`${ROUGH}\nN10 G0 X50.\nN20 G1 Z-5. F0.1`);
	assert.deepEqual([line(13), line(14)], [["G0 X50 Z2"], ["G1 X50 Z-5"]]);
	assert.deepEqual(line(11).slice(0, 2), ["G0 X20 Z2", "G1 X20 Z-10"], "G70 finishes the shape its G71 used");
	// The shape of a cycle that names an earlier one isn't skipped twice.
	const again = run(ROUGH.replace("G70 P10 Q20", "G71 P10 Q20 F0.2\nG0 X70."));
	assert.deepEqual(again.line(12), ["G0 X70 Z2"]);
});

test("G72 roughs along X, and G73 repeats the shape closer and closer", () => {
	const facing = runBoth(`${HEAD}G0 X60. Z2.\nG72 W3. R1.\nG72 P10 Q20 U1. W0.2 F0.3\nN10 G0 Z-10.\nG1 X40.\nZ-4.\nN20 X20. Z2.`);
	assert.deepEqual(facing.line(5).slice(0, 5), ["G0 X61 Z2.2", "G0 X61 Z-0.8", "G1 X31 Z-0.8", "G1 X33 Z0.2", "G0 X61 Z0.2"]);
	// FANUC 0i-F lathe manual, p. 77: passes 16, 9 and 2 mm away along Z.
	const repeat = runBoth("G21 G18 G99\nG97 S180 M3\nG0 X220. Z160.\nG73 U14. W14. R3\nG73 P14 Q19 U4. W2. F0.3\nN14 G0 X80. W-40.\nG1 W-20. F0.15\nX120. W-10.\nW-20.\nG2 X160. W-20. R20.\nN19 G1 X180. W-10.");
	assert.deepEqual(repeat.line(5).filter((move, index) => index % 7 === 0), ["G0 X252 Z176", "G0 X238 Z169", "G0 X224 Z162", "G0 X220 Z160"]);
});

test("G76 cuts to the depths of FANUC's example, and pulls out by its lead", () => {
	// FANUC 0i-F lathe manual, p. 87.
	const { line, time } = runBoth("G21 G18 G99\nG97 S500 M3\nG0 X80. Z130.\nG76 P011060 Q100 R200\nG76 X60.64 Z25. P3680 Q1800 F6.");
	const threads = line(5).filter(move => move.startsWith("G32"));
	assert.deepEqual(threads.filter((move, index) => index % 2 === 0), ["G32 X64.4 Z31", "G32 X62.909 Z31", "G32 X61.765 Z31", "G32 X61.04 Z31", "G32 X60.64 Z31"]);
	assert.equal(threads.at(-1), "G32 X72.64 Z25", "45 degrees out over one lead");
	assert.equal(line(5).at(-1), "G0 X80 Z130");
	assert.equal(time.summary.unknownTimeRows, 0);
	// Its first line stays until the program gives another.
	const again = run("G21 G18 G99\nG97 S500 M3\nG0 X80. Z130.\nG76 P020060 Q100 R200\nG76 X60.64 Z25. P3680 Q1800 F6.\nG0 X90.\nG76 X60.64 Z25. P3680 Q1800 F6.");
	assert.equal(again.line(7).filter(move => move === "G32 X60.64 Z25").length, 2, "two finishing passes, no pull-out");
	assert.match(run("G0 X80. Z130.\nG76 X60.64 Z25. P3680 Q1800 F6.").notSimulated[0].warnings.join(), /NEEDS ITS FIRST LINE/);
});

test("without X in G74 or Z in G75, the sign of R is the way the tool moves away", () => {
	const last = source => run(`${HEAD}G0 X50. Z-10.\n${source}`).line(5).slice(-3);
	assert.deepEqual(last("G75 R0.5\nG75 X40. R1. F0.1"), ["G0 X40 Z-9", "G0 X50 Z-9", "G0 X50 Z-10"]);
	assert.deepEqual(last("G75 R0.5\nG75 X40. R-1. F0.1"), ["G0 X40 Z-11", "G0 X50 Z-11", "G0 X50 Z-10"]);
	assert.deepEqual(last("G74 R0.5\nG74 Z-20. R1. F0.1"), ["G0 X52 Z-20", "G0 X52 Z-10", "G0 X50 Z-10"]);
	// With both, it's away from the way it steps.
	assert.equal(run(`${HEAD}G0 X50. Z-10.\nG75 R0.5\nG75 X40. Z-16. Q3000 R1. F0.1`).line(5)[1], "G0 X40 Z-9");
});

test("P and Q without a decimal point count in the smallest step, in millimetres and inches", () => {
	const pecks = source => run(`${source}\nG0 X50. Z1.\nG74 R0.1\nG74 Z-2. Q5000 F0.1`).line(4).filter(move => move.startsWith("G1")).map(move => move.split(" ")[2]);
	assert.deepEqual(pecks("G21"), ["Z-2"]);
	assert.deepEqual(pecks("G20"), ["Z0.5", "Z0", "Z-0.5", "Z-1", "Z-1.5", "Z-2"]);
});

test("single passes stay on, keep X, Z and R, and step from the start with U and W", () => {
	// FANUC 0i-F lathe manual, p. 49.
	const { line } = runBoth(`${HEAD}G0 X60. Z2.\nG90 U-8. W-66. F0.4\nU-16.\nU-24. R-2.\nU-32.`);
	assert.deepEqual([4, 5, 6, 7].map(number => line(number)[1]), ["G1 X52 Z-64", "G1 X44 Z-64", "G1 X36 Z-64", "G1 X28 Z-64"]);
	assert.deepEqual([line(5)[0], line(6)[0], line(7)[0]], ["G0 X44 Z2", "G0 X32 Z2", "G0 X24 Z2"], "the taper stays too");
	const facing = runBoth(`${HEAD}G0 X60. Z2.\nG94 X20. Z-3. F0.2\nZ-6.`);
	assert.deepEqual(facing.line(5), ["G0 X60 Z-6", "G1 X20 Z-6", "G1 X20 Z2", "G0 X60 Z2"]);
});

test("G92 pulls out over the machine's own number of leads, and never past the start", () => {
	const pass = threadPullOut => run(`${HEAD}G0 X26. Z5.\nG92 X18. Z-20. F2.`, { options: { ...lathe, threadPullOut } }).line(4);
	assert.deepEqual(pass(0), ["G0 X18 Z5", "G32 X18 Z-20", "G0 X26 Z-20", "G0 X26 Z5"]);
	assert.deepEqual(pass(0.5), ["G0 X18 Z5", "G32 X18 Z-19", "G32 X20 Z-20", "G0 X26 Z-20", "G0 X26 Z5"]);
	assert.deepEqual(pass(3), ["G0 X18 Z5", "G32 X18 Z-14", "G32 X26 Z-20", "G0 X26 Z5"]);
});

test("drilling on the face and the side: R from the tool, C positions and repeats", () => {
	const hole = "G21 G18 G98\nG97 S1000 M13\nG0 X50. Z5. C0.\n";
	// FANUC 0i-F lathe manual, p. 95.
	const face = runBoth(`${hole}G83 Z-40. R-5. Q15000 F50.\nC90. Q15000\nC180.\nG80`);
	assert.deepEqual(face.line(4), ["G0 X50 Z0", "G1 X50 Z-15", "G0 X50 Z-14.5", "G1 X50 Z-30", "G0 X50 Z-29.5", "G1 X50 Z-40", "G0 X50 Z5"]);
	assert.equal(face.line(5).length, face.line(4).length + 1, "and a turn of C first");
	assert.deepEqual(face.line(6).slice(1), ["G0 X50 Z0", "G1 X50 Z-40", "G0 X50 Z5"], "Q is for its own block only");
	const around = run(`${hole}G83 H30. Z-10. R-4. F50. K3`);
	assert.deepEqual(around.rows.filter(row => row.cycleId && row.end.z === -10).map(row => row.end.c), [30, 60, 90]);
	const side = runBoth(`${hole}G0 X60. Z-10.\nG87 X30. R-2. P500 F50.\nW-10.`);
	assert.deepEqual(side.line(5), ["G0 X56 Z-10", "G1 X30 Z-10", "G0 X60 Z-10"], "R is a radius");
	assert.deepEqual(side.line(6)[0], "G0 X60 Z-20");
	assert.equal(side.time.rows.filter(row => row.type === "dwell").length, 2);
	const bore = run(`${hole}G85 Z-10. R-4. F50.`).time.rows.filter(row => row.lineNumber === 4 && row.instruction === "G1");
	assert.deepEqual(bore.map(row => row.feed), [50, 100], "a bore comes back at twice the feed");
});

test("a hole code given again keeps what kind of R it was, and new pecks replace the old ones", () => {
	const side = run("G21 G18 G98\nG97 S1000 M13\nG0 X60. Z-10.\nG87 X40. R-2. F50.\nG88 Z-20.");
	assert.deepEqual(side.line(5).slice(0, 2), ["G0 X60 Z-20", "G0 X56 Z-20"]);
	const haas = optionsOf("haas-ngc-lathe");
	const holes = run("G21 G18 G98\nG97 S1000 M3\nG0 X0. Z2.\nG81 Z-5. R1. F50.\nG82 X10.\nG83 Z-20. I8. J2. K4.\nG83 X20. Q15.", { options: haas });
	assert.deepEqual(holes.line(5).slice(0, 2), ["G0 X10 Z2", "G0 X10 Z1"]);
	assert.deepEqual([6, 7].map(number => holes.line(number).filter(move => move.startsWith("G1")).map(move => move.split(" Z")[1])), [["-7", "-13", "-17", "-20"], ["-14", "-20"]]);
});

test("a Haas thread follows M24 and the machine's smallest cut, and its taps start the spindle", t => {
	const haas = optionsOf("haas-ngc-lathe");
	const thread = (code, extra) => run(`G21 G18 G99\nG97 S500 M3\n${code}\nG0 X24. Z5.\nG76 X18. Z-20. K1. D0.1 F1.5`, { options: { ...haas, ...extra } }).line(5);
	assert.equal(thread("M23").filter(move => move === "G32 X21 Z-20").length, 1, "the last pass pulls out over one lead");
	assert.ok(thread("M24").every(move => !/^G32/.test(move) || move.endsWith("Z-20")));
	const passes = extra => thread("M23", extra).filter(move => /^G0 X\S+ Z/.test(move) && !move.startsWith("G0 X24")).length;
	// (K / D) squared, or 36 with Haas's own Setting 99 of 0.001 in.
	assert.deepEqual([passes({}), passes({ threadSmallestCut: 0.0254 })], [100, 36]);
	const { machine } = getMachinePresets().find(item => item.preset.id === "haas-ngc-lathe");
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...GENERIC_MACHINE_PROFILE, ...machine, id: "haas", label: "Haas", warnLatheSpindleStopped: true }]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "haas");
	t.after(() => configurationValues.clear());
	const alerts = code => {
		let found;
		updateDiagnostics(makeDocument(`G21 G18 G99\nM5\nS500\nG0 X0. Z5.\n${code} Z-10. R2. F1.\nG80\nM30`), { set(uri, values) { found = values; }, delete() {} });
		return found.map(item => item.code);
	};
	assert.deepEqual([alerts("G84"), alerts("G184"), alerts("G81")], [[], [], ["spindleStopped"]]);
});

test("a control that ignores the sign of R starts on the tool's side of the hole", () => {
	const hole = (from, block) => run(`${HEAD}G0 ${from}\n${block} F0.1`, { options: optionsOf("mitsubishi-lathe-2") }).line(4);
	for (const r of ["R3.", "R-3."]) {
		assert.deepEqual(hole("X50. Z5.", `G83 Z-20. ${r}`), ["G0 X50 Z2", "G1 X50 Z-20", "G0 X50 Z5"], r);
		assert.deepEqual(hole("X50. Z5.", `G83 W-20. ${r}`), ["G0 X50 Z2", "G1 X50 Z-18", "G0 X50 Z5"], r);
		assert.deepEqual(hole("X40. Z-10.", `G87 X0. ${r}`), ["G0 X34 Z-10", "G1 X0 Z-10", "G0 X40 Z-10"], r);
		assert.deepEqual(hole("X10. Z-10.", `G87 X30. ${r}`), ["G0 X16 Z-10", "G1 X30 Z-10", "G0 X10 Z-10"], "outward from inside");
	}
});

test("Mazak's number of holes is K or L, and Mach4's wait is in seconds", () => {
	const mazak = optionsOf("mazak-eia-lathe"), mach4 = optionsOf("mach4-lathe");
	const holes = count => run(`${HEAD}G0 X50. Z5.\nG83 U-10. Z-20. R3. ${count} F0.1`, { options: mazak }).line(4).filter(move => move.startsWith("G1"));
	assert.deepEqual(holes("K3"), ["G1 X40 Z-20", "G1 X30 Z-20", "G1 X20 Z-20"]);
	assert.deepEqual(holes("L3"), holes("K3"));
	const seconds = wait => run(`${HEAD}G0 X0 Z5.\nG83 Z-20. R2. ${wait} F0.1`, { options: mach4 }).time.summary.totalTimeSeconds;
	assert.equal(round(seconds("P2") - seconds("")), 2);
	assert.equal(round(seconds("P0.5") - seconds("")), 0.5);
});

test("a number of holes, passes or steps isn't asked for a decimal point, and formatting leaves it", t => {
	for (const [id, line, formatted] of [
		["mazak-eia-lathe", "G83 X20. Z-20 R3 Q8000 K4 F.1", "G83 X20.000 Z-20.000 R3.000 Q8000 K4 F0.100"],
		["mazak-eia-lathe", "G83 X20. Z-20 R3 Q8000 L4 F.1", "G83 X20.000 Z-20.000 R3.000 Q8000 L4 F0.100"],
		// R50 is 0.05 mm: with a point it would be 50.
		["mitsubishi-lathe-2", "G76 P010060 Q100 R50", "G76 P010060 Q100 R50"],
		["mitsubishi-lathe-2", "G76 P010060 Q100 R.05", "G76 P010060 Q100 R0.050"],
		["mitsubishi-lathe-2", "G74 X20 Z-20 I2000 K5000 F.1", "G74 X20.000 Z-20.000 I2000 K5000 F0.100"],
		["mitsubishi-lathe-2", "G73 U6 W3 R3", "G73 U6.000 W3.000 R3"],
		["fagor-8055-lathe", "G62 X40 Z-5 L20. I3 Q0 A90 J2 D2. F.1", "G62 X40.000 Z-5.000 L20. I3.000 Q0 A90.000 J2 D2. F0.100"]
	]) {
		const { machine } = getMachinePresets().find(item => item.preset.id === id);
		configurationValues.clear();
		t.after(() => configurationValues.clear());
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{ ...GENERIC_MACHINE_PROFILE, ...machine, id: "own" }]);
		configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "own");
		const document = makeDocument(line, { uri: `whole-${Math.random()}.nc` });
		assert.equal(formatDocumentText(line, getFormattingOptions(document, { decimalPlaces: 3, addMissingDecimal: true })), formatted, id);
		const found = [];
		updateDiagnostics(makeDocument(formatted, { uri: `whole-${Math.random()}.nc` }), { set: (_, warnings) => found.push(...warnings), delete() {} });
		assert.deepEqual(found.filter(warning => /decimal point/.test(warning.message)).map(warning => warning.message), [], `${id} ${line}`);
	}
});

test("on a Fagor, F is only for the last roughing pass and the feed from before comes back", () => {
	const options = optionsOf("fagor-8055-lathe");
	const part = words => run(`G71 G18 G95\nG97 S1000 M3\nG0 X51. Z2. F0.3\nG81 X20. Z0 Q40. R-20. C5. L0.5 M0.2 ${words}\nG1 X60.`, { options });
	const feeds = ({ time }, line) => time.rows.filter(row => row.lineNumber === line && row.instruction === "G1").map(row => row.feed).filter((feed, index, all) => feed !== all[index - 1]);
	const all = part("F0.2 H0.1");
	assert.deepEqual(feeds(all, 4), [0.3, 0.2, 0.1]);
	assert.deepEqual(feeds(all, 5), [0.3]);
	assert.deepEqual(feeds(part("H0.1"), 4), [0.3, 0.1], "without F there is no last roughing pass");
	assert.equal(part("").line(4).filter(move => move === "G1 X21 Z0.2").length, 1);
	assert.equal(all.line(4).filter(move => move === "G1 X21 Z0.2").length, 2);
});

test("every lathe preset runs its cycles with its own codes", () => {
	const known = new Map(CANNED_CYCLES.map(entry => [entry.id, entry]));
	for (const { preset: { id }, machine } of getMachinePresets().filter(item => item.machine.machineMode !== "mill")) {
		const options = { ...optionsOf(id), rapidRates: { c: 36000 } };
		const table = dialect.getGCodeDialectProfile(options.gCodeDialectId).bindings.lathe;
		for (const [operation, value] of Object.entries(machine.bindings.lathe)) assert.equal(Boolean(table[operation]), Boolean(value), `${id}: ${operation} keeps its code`);
		const bound = Object.keys(table).filter(operation => table[operation] && known.get(operation)?.example);
		assert.ok(bound.length >= 13, id);
		for (const operation of bound) {
			const { commonCode, example } = known.get(operation);
			const program = example.program.map(line => line.replace(new RegExp(`(^|\\s)G${String(commonCode).replace(".", "\\.")}(?![\\d.])`), `$1G${table[operation].code}`));
			const { rows } = motion.analyzeVisionRange(makeDocument(program.join("\n")), undefined, options);
			const place = ({ x, z, c }) => [x, z, ...(c === undefined ? [] : [c])].map(value => Number(value.toFixed(4)) + 0);
			assert.deepEqual(rows.filter(row => row.cycleId === operation).map(row => [row.instruction, ...place(row.end)].join(" ")),
				example.moves.map(move => move.replace(/ [XZC]/g, " ")), `${id}: G${table[operation].code} ${operation}`);
		}
	}
});

test("broaching cuts out to X in strokes, and a line with only C cuts the next slot", () => {
	const haas = { ...optionsOf("haas-ngc-lathe"), rapidRates: { c: 36000 } };
	const { rows, line, time } = runBoth("G21 G18 G98\nM19\nG0 X20. Z5. C0.\nG156 X22. Z-10. I0.5 D-0.2 F1000.\nC90.\nU1.\nG80\nG0 X50.", { options: haas });
	assert.deepEqual(line(4).filter(move => move.startsWith("G1")), ["G1 X20 Z-10", "G1 X21 Z-10", "G1 X22 Z-10"]);
	assert.deepEqual(line(5).slice(1), line(4), "the same strokes, turned");
	assert.equal(rows.filter(row => row.lineNumber === 5 && row.type === "motion").at(-1).end.c, 90);
	assert.deepEqual(line(6).filter(move => move.startsWith("G1")), ["G1 X20 Z-10", "G1 X21 Z-10"], "U is from where the tool is");
	assert.equal(line(4).at(-1), "G0 X20 Z5");
	assert.equal(time.summary.unknownTimeRows, 0);
});

test("a word the cycle doesn't read, or can't be worked out, is refused and moves nothing", () => {
	const refused = source => run(`${HEAD}G0 X60. Z2.\n${source}\nG0 X100.`);
	for (const [source, reason] of [
		["G90 X50. Z-10. K2. F0.2", /K isn't a word turn_cycle_fanuc reads/],
		["G90 X50. Z#5 F0.2", /can't work out the value of Z/],
		["G90 X50. F0.2", /needs both X and Z/],
		["G75 R0.5\nG75 X40. Z-10. P2000 F0.1", /NEEDS Q, THE STEP ALONG Z/],
		["G74 R0.5\nG74 X40. E2. Z-10. P2000 Q1000 F0.1", /E isn't a word/]
	]) {
		const { notSimulated, rows } = refused(source);
		assert.match(notSimulated[0]?.warnings.join() || "", reason, source);
		assert.ok(!rows.some(row => row.cycleId), source);
		assert.equal(show(rows.at(-1)), "G0 X100 Z2", source);
	}
});
