const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { makeTraceTooltip } = require("../src/kaijuTrace/statusBar");

const trace = source => buildExecutionTrace(makeDocument(source));

test("a full run has no stop and keeps its short tooltip", () => {
	const result = trace("G0 X1.\nM30");
	assert.equal(result.stop, undefined);
	assert.match(makeTraceTooltip(result), /^KAIJU Trace completed \d+ execution steps\.$/);
});

test("an alarm reached by running on from a jump says where, why and how", () => {
	const source = [
		"#100 = 1.",
		"IF[#100 GT 5.] GOTO 81",
		"GOTO 41",
		"N41 (CALCULATIONS)",
		"#101 = 2.",
		"N81 (OUT OF BOUNDS)",
		"#3000 = 1 (GAIKEI MONDAI)",
		"M30",
		"N99",
		"M30"
	].join("\n");
	const result = trace(source);
	assert.equal(result.status, "terminal");
	assert.deepEqual({ ...result.stop, problem: undefined }, {
		line: 6,
		message: "#3000 alarm \"GAIKEI MONDAI\": the control would alarm and stop here.",
		problem: undefined,
		arrival: { jumps: [{ from: 2, to: 3 }], olderJumps: false }
	});
	const tooltip = makeTraceTooltip(result);
	assert.match(tooltip, /^KAIJU Trace stopped at line 7 after \d+ execution steps\./);
	assert.match(tooltip, /Why: #3000 alarm "GAIKEI MONDAI"/);
	assert.match(tooltip, /\nPath: L1 ↓ L3 → L4 ↓ L7 ✕$/);
});

test("an alarm reached by a jump, or with no jump at all, says so", () => {
	assert.deepEqual(trace("GOTO 9\nM30\nN9 #3000 = 2\nM30").stop.arrival, { jumps: [{ from: 0, to: 2 }], olderJumps: false });
	assert.match(makeTraceTooltip(trace("GOTO 9\nM30\nN9 #3000 = 2\nM30")), /\nPath: L1 → L3 ✕$/);
	const plain = trace("G0 X1.\n#3000 = 1\nM30");
	assert.equal(plain.stop.message, "#3000 alarm: the control would alarm and stop here.");
	assert.match(makeTraceTooltip(plain), /\nPath: L1 ↓ L2 ✕$/);
});

test("an error stop states its problem once, at the top", () => {
	const result = trace("#1 = 0\nGOTO 77\nM30");
	assert.equal(result.stopReason, "error");
	assert.equal(result.stop.line, 1);
	assert.equal(result.stop.problem, result.problems.at(-1));
	const tooltip = makeTraceTooltip(result);
	assert.match(tooltip, /^KAIJU Trace stopped at line 2 /);
	assert.equal(tooltip.split(result.stop.message).length, 2, "not repeated in the problem list");
});

test("division by zero keeps its own reason", () => {
	const result = trace("#1 = 0\n#2 = 4 / #1\nM30");
	assert.equal(result.status, "terminal");
	assert.match(result.stop.message, /^Division by zero in 4 \/ #1/);
});

test("a loop the run was caught in shows round, from its top to the jump back up", () => {
	const repeating = trace("N10 G0 X1.\nG0 X2.\nGOTO 10\nM30");
	assert.equal(repeating.status, "repeating");
	assert.deepEqual(repeating.stop.loop, { top: 0, back: 2, jumps: [{ from: 2, to: 0 }] });
	assert.equal(repeating.stop.arrival, undefined);
	assert.match(makeTraceTooltip(repeating), /\nLoop: L1 ↓ L3 → L1 ↻$/);
	assert.match(makeTraceTooltip(trace("#1=0\nWHILE[#1 LT 5] DO1\nG0 X1.\nEND1\nM30")), /WHILE loop can never end[^]*\nLoop: L2 ↓ L4 → L2 ↻$/);
	assert.match(makeTraceTooltip(trace("G0 X1.\nN10 GOTO 10\nM30")), /\nLoop: L2 ↻$/);
	const capped = buildExecutionTrace(makeDocument("#1=0\nN10 #1=#1+1\nG0 X#1\nIF[#1 LT 0] GOTO 20\nGOTO 10\nN20 M30"), { maxExecutionSteps: 1000 });
	assert.equal(capped.status, "capped");
	assert.match(makeTraceTooltip(capped), /\nLoop: L2 ↓ L5 → L2 ↻$/);
	// The cap with no jump back up has no loop to show.
	const straight = buildExecutionTrace(makeDocument("#1=0\n".repeat(20) + "M30"), { maxExecutionSteps: 10 });
	assert.equal(straight.stop.loop, undefined);
	assert.doesNotMatch(makeTraceTooltip(straight), /Path:|Loop:/);
});

test("a repeating outer loop with an inner loop reports the outer cycle, not the inner jumps", () => {
	const source = [
		"#1 = 2.5",
		"N10 (INNER)",
		"#1 = #1 - 1",
		"IF[#1 LE 0] THEN #1 = 0",
		"IF[#1 LE 0] GOTO 20",
		"GOTO 10",
		"N20 (OUTER)",
		"#1 = 4",
		"GOTO 10",
		"M30"
	].join("\n");
	const result = trace(source);
	assert.equal(result.status, "repeating");
	assert.equal(result.stop.line, 6);
	assert.deepEqual(result.stop.loop, {
		top: 1,
		back: 8,
		jumps: [{ from: 4, to: 6 }, { from: 8, to: 1 }]
	});
	assert.equal(result.stop.arrival, undefined);
	assert.match(makeTraceTooltip(result), /\nLoop: L2 ↓ L5 → L7 ↓ L9 → L2 ↻$/);
});

test("a repeating inner-and-outer loop sharing one label picks the outer back-jump", () => {
	const source = [
		"#1 = 0",
		"N10 #1 = #1 + 1",
		"IF[#1 LT 3] GOTO 10",
		"N20 #1 = 0",
		"GOTO 10",
		"M30"
	].join("\n");
	const result = trace(source);
	assert.equal(result.status, "repeating");
	assert.deepEqual(result.stop.loop, { top: 1, back: 4, jumps: [{ from: 4, to: 1 }] });
	assert.match(makeTraceTooltip(result), /\nLoop: L2 ↓ L5 → L2 ↻$/);
});

test("the way in shows at most five line numbers, with … when it leaves jumps out", () => {
	const chain = n => Array.from({ length: n }, (_, i) => `N${2 * i + 1} GOTO ${2 * i + 3}\nM30`).join("\n") + `\nN${2 * n + 1} G0 X1.\n#3000 = 1\nM30`;
	const path = source => makeTraceTooltip(trace(source)).match(/Path: .*/)[0];
	assert.equal(path(chain(2)), "Path: L1 → L3 → L5 ↓ L6 ✕");
	assert.equal(path(chain(3)), "Path: L1 → L3 → L5 → L7 ↓ L8 ✕");
	assert.equal(path(chain(6)), "Path: … L7 → L9 → L11 → L13 ↓ L14 ✕");
	assert.equal(path("#3000 = 1\nM30"), "Path: L1 ✕");
	// Five numbers at most: two jumps that each run on need … for the third.
	const spread = "GOTO 3\nM30\nN3 G0 X1.\nGOTO 6\nM30\nN6 G0 X2.\nGOTO 9\nM30\nN9 G0 X3.\n#3000 = 1\nM30";
	assert.equal(path(spread), "Path: … L4 → L6 ↓ L7 → L9 ↓ L10 ✕");
	for (const source of [chain(2), chain(3), chain(6), spread]) assert.ok(path(source).match(/L\d+/g).length <= 5, source);
});
