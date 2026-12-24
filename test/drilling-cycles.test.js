const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const cycles = require("../src/MetaCannedCycles");

// Expected paths and times are worked out by hand from FANUC's documented
// cycle sequences (initial plane Z10, R2, Z-10, F100 mm/min, rapids 600 mm/min).
const options = { machineMode: "mill", gCodeDialectId: "fanucIso", defaultFeedMode: "perMinute", rapidRate: 600, samples: 24 };
const start = "G17 G90 G94\nG0 X0 Y0 Z10\n";
const cycleRows = (block, extra = {}) => motion.analyzeVisionRange(makeDocument(start + block), undefined, { ...options, ...extra }).rows.filter(row => row.cycleId);
const report = (block, extra = {}) => motion.analyzeChronobladeRange(makeDocument(start + block), undefined, { ...options, ...extra });
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);
const zPath = rows => rows.map(row => row.end.z);

test("G83 pecks Q at a time, back to R after each peck, then down to just above the last bottom", () => {
	const rows = cycleRows("G99 G83 X10 Y0 Z-10 R2 Q4 F100");
	assert.deepEqual(zPath(rows), [10, 2, -2, 2, -1, -6, 2, -5, -10, 2]);
	const summary = report("G99 G83 X10 Y0 Z-10 R2 Q4 F100").summary;
	close(summary.cuttingTimeSeconds, (4 + 5 + 5) / 100 * 60, "feeds 4 + (Q + clearance) + (Q + clearance)");
	close(summary.rapidTimeSeconds, (10 + 8 + 4 + 3 + 8 + 7 + 12) / 600 * 60, "rapids");
	assert.equal(summary.unknownTimeRows, 0);
	// The clearance is a machine parameter.
	assert.deepEqual(zPath(cycleRows("G99 G83 X10 Y0 Z-10 R2 Q4 F100", { peckClearance: 0.5 })), [10, 2, -2, 2, -1.5, -6, 2, -5.5, -10, 2]);
});

test("G73 breaks the chip with a small retract between pecks", () => {
	assert.deepEqual(zPath(cycleRows("G99 G73 X10 Y0 Z-10 R2 Q4 F100")), [10, 2, -2, -1.5, -6, -5.5, -10, 2]);
	close(report("G99 G73 X10 Y0 Z-10 R2 Q4 F100").summary.cuttingTimeSeconds, (4 + 4.5 + 4.5) / 100 * 60, "G73 feeds");
	assert.deepEqual(zPath(cycleRows("G99 G73 X10 Y0 Z-10 R2 Q4 F100", { chipBreakRetract: 1 })), [10, 2, -2, -1, -6, -5, -10, 2]);
});

test("pecks that divide the depth exactly leave no sliver from adding Q up", () => {
	for (const [r, z, q, count] of [["1.", "-10.", "1.1", 10], ["1.", "-5.", ".3", 20], ["2.", "-5.", "0.1", 70], ["1.", "-2.", "[1/3]", 9], ["2.", "-10.", "5.", 3], ["1.", "-1.", "1.999", 2]]) {
		for (const code of ["G83", "G73"]) {
			const feeds = cycleRows(`G99 ${code} X10 Y0 Z${z} R${r} Q${q} F100`).filter(row => row.motionCode === 1);
			assert.equal(feeds.length, count, `${code} R${r} Z${z} Q${q}`);
			assert.equal(feeds.at(-1).end.z, Number(z), "the last peck ends at Z");
		}
	}
});

test("a dwell P with a decimal point is in seconds, as on Haas", () => {
	const dwells = block => report(block).rows.filter(row => row.type === "dwell").map(row => row.timeSeconds);
	assert.deepEqual(dwells("G4 P2.\nG4 P2\nG4 P.5\nG04 P2000\n#1=2.5\nG4 P#1\nG4 X1.5"), [2, 0.002, 0.5, 2, 0.0025, 1.5]);
	assert.deepEqual(dwells("G99 G82 X10 Y0 Z-10 R2 P1.5 F100\nX20\nX30 P500\nG80"), [1.5, 1.5, 0.5]);
	assert.deepEqual(dwells("G99 G89 X10 Y0 Z-10 R2 P0.3 F100\nG80"), [0.3]);
});

test("G82 and G89 dwell at the bottom; dwell time is counted, not drawn", () => {
	const spot = report("G99 G82 X10 Y0 Z-10 R2 P500 F100").summary;
	close(spot.dwellTimeSeconds, 0.5, "G82 P500");
	close(spot.cuttingTimeSeconds, 12 / 100 * 60, "G82 feed");
	assert.deepEqual(zPath(cycleRows("G99 G82 X10 Y0 Z-10 R2 P500 F100")), [10, 2, -10, 2]);
	const dwellBore = report("G99 G89 X10 Y0 Z-10 R2 P1000 F100").summary;
	close(dwellBore.dwellTimeSeconds, 1, "G89 P1000");
	close(dwellBore.cuttingTimeSeconds, 24 / 100 * 60, "G89 feeds in and out");
});

test("boring and tapping cycles feed out; G86 and G76 rapid out", () => {
	for (const code of ["G85", "G84", "G74"]) {
		assert.deepEqual(zPath(cycleRows(`G98 ${code} X10 Y0 Z-10 R2 F100`)), [10, 2, -10, 2, 10], `${code} feeds out to R, then G98 returns to the initial plane`);
		close(report(`G98 ${code} X10 Y0 Z-10 R2 F100`).summary.cuttingTimeSeconds, 24 / 100 * 60, code);
	}
	for (const code of ["G86", "G76"]) {
		assert.deepEqual(zPath(cycleRows(`G98 ${code} X10 Y0 Z-10 R2 F100`)), [10, 2, -10, 10], `${code} rapids out`);
	}
});

test("modal holes repeat the cycle at each new position", () => {
	const rows = cycleRows("G99 G83 X10 Y0 Z-10 R2 Q6 F100\nX20\nG98 X30\nG80");
	const holes = [...new Set(rows.map(row => row.lineNumber))];
	assert.equal(holes.length, 3);
	assert.equal(rows.at(-1).end.z, 10, "the last hole returns to the initial plane (G98)");
});

test("G83 with a peck no deeper than the clearance has no rapid from R to R", () => {
	assert.deepEqual(zPath(cycleRows("G99 G83 X10 Y0 Z0 R2 Q1 F100")), [10, 2, 1, 2, 0, 2]);
	assert.equal(report("G99 G83 X10 Y0 Z0 R2 Q1 F100").summary.unknownTimeRows, 0);
});

test("a dwell between holes is a dwell, not a hole or the cycle's own P", () => {
	const { rows, summary } = report("G99 G82 X10 Y0 Z-10 R2 P500 F100\nG4 X1.\nX20\nG4 P5000\nX30\nG80");
	assert.deepEqual(rows.filter(row => row.type === "dwell").map(row => [row.lineNumber, row.timeSeconds]), [[3, 0.5], [4, 1], [5, 0.5], [6, 5], [7, 0.5]]);
	assert.equal(rows.some(row => row.type === "motion" && (row.lineNumber === 4 || row.lineNumber === 6)), false);
	close(summary.cuttingTimeSeconds, 3 * 12 / 100 * 60, "three holes");
	// As written, a call's P isn't the cycle's either, and the hole beside it is drilled.
	const written = report("G99 G82 X10 Y0 Z-10 R2 P500 F100\nX20 M98 P8001\nM98 P8002\nX30\nG80");
	assert.deepEqual(written.rows.filter(row => row.type === "dwell").map(row => row.timeSeconds), [0.5, 0.5, 0.5]);
});

test("frame shifts and transforms between holes don't drill or change the cycle", () => {
	const program = block => `G99 G81 X10 Y0 Z-10 R2 F100\n${block}\nX20\nG80`;
	for (const block of ["G52 X50. Y0", "G92 X0 Y0", "G68 X0 Y0 R45.", "G51.1 X0"]) {
		const rows = cycleRows(program(block));
		assert.equal(rows.some(row => row.lineNumber === 4), false, block);
		assert.deepEqual(zPath(rows.filter(row => row.lineNumber === 5)), [2, -10, 2], block);
	}
	assert.deepEqual(zPath(cycleRows(program("G98")).filter(row => row.lineNumber === 5)), [2, -10, 10], "G98 on its own still counts");
});

test("a G91 cycle leaves the tool at its own R, after all its repeats", () => {
	const rows = block => motion.analyzeVisionRange(makeDocument(start + block), undefined, options).rows;
	const once = rows("G91 G99 G81 X10. Z-7. R-3. F100\nG90 X30.\nG80\nG0 X50.");
	assert.deepEqual(once.filter(row => row.lineNumber === 3 && row.motionCode === 1).map(row => [row.start.z, row.end.z]), [[7, 0]], "R from the initial plane, Z from R");
	assert.deepEqual(zPath(once.filter(row => row.lineNumber === 4)), [7, 0, 7], "the same hole in G90");
	assert.equal(once.at(-1).start.z, 7);
	const repeated = rows("G91 G98 G81 X10. Z-7. R-3. F100 K5\nG80\nG0 X10.").at(-1);
	assert.deepEqual([repeated.start.x, repeated.start.z, repeated.end.x], [50, 10, 60]);
	// Given in G90 and stepped in G91, R and Z stay as they were.
	const stepped = rows("G99 G81 X10. Z-7. R2. F100\nG91 X10. L3\nG80\nG0 X5.");
	assert.deepEqual([stepped.filter(row => row.lineNumber === 4 && row.motionCode === 1).map(row => row.end.z), stepped.at(-1).start.x, stepped.at(-1).start.z], [[-7, -7, -7], 40, 2]);
	assert.match(rows("G91 G99 G81 X10. Z-7. R-3. F100 K0\nG80\nG0 X5.").at(-1).warnings[0], /X isn't known since G81 K0/);
	assert.match(rows("G99 G81 X10. Z-7. R#500 F100\nG80\nG0 X5.").at(-1).warnings[0], /Z isn't known since G81/);
});

test("a peck cycle without a usable Q is reported, not guessed", () => {
	for (const block of ["G99 G83 X10 Y0 Z-10 R2 F100", "G99 G83 X10 Y0 Z-10 R2 Q0 F100", "G99 G83 X10 Y0 Z-1000 R2 Q0.5 F100"]) {
		const result = report(block);
		assert.equal(result.summary.unknownTimeRows, 1, block);
		assert.match(result.rows.at(-1).warnings.join(" "), /positive Q|more than 1000 pecks/, block);
	}
});

test("every FANUC mill cycle is simulated", () => {
	// Entries only a preset binds may have no behaviour yet.
	const entries = cycles.getCannedCycles("mill").filter(({ shared }) => shared !== false);
	assert.equal(entries.length, 12);
	for (const entry of entries) assert.equal(entry.support, "Simulated (G17)", entry.id);
});

// FANUC 0i-F mill manual, B-64604EN-2/01, p. 65: past the part to R, up to Z, dwell, out.
test("G87 goes down to R below the part, cuts up to Z and returns to the initial level", () => {
	for (const mode of ["G98", "G99"]) {
		const block = `${mode} G87 X20 Y0 Z-5 R-25 Q2 P1000 F80`;
		const rows = cycleRows(block);
		assert.deepEqual(rows.map(row => [row.motionCode, row.end.x, row.end.z]), [[0, 20, 10], [0, 20, -25], [1, 20, -5], [0, 20, 10]], mode);
		const { summary } = report(block);
		close(summary.cuttingTimeSeconds, 20 / 80 * 60, "up from -25 to -5");
		close(summary.rapidTimeSeconds, (20 + 35 + 15) / 600 * 60, "over, down and out");
		close(summary.dwellTimeSeconds, 1, "P1000");
		assert.equal(summary.unknownTimeRows, 0);
	}
	assert.deepEqual(zPath(cycleRows("G91 G87 X20 Z20 R-35 Q2 F80")), [10, -25, -5, 10], "in G91, R is from the initial level and Z from R");
	assert.deepEqual(zPath(cycleRows("G99 G87 X20 Y0 Z-5 R-25 Q2 F80\nX40")), [10, -25, -5, 10, 10, -25, -5, 10], "the next hole starts from the initial level");
	for (const block of ["G87 X20 Y0 Z-25 R2 Q2 F80", "G87 X20 Y0 Z15 R-25 Q2 F80"]) {
		const { rows, summary } = report(block);
		assert.equal(summary.unknownTimeRows, 1, block);
		assert.match(rows.at(-1).warnings.join(" "), /Back boring/, block);
	}
});

// p. 67. How long the operator takes isn't known, so it isn't counted.
test("G88 feeds in, dwells, and leaves for R or the initial level after the operator", () => {
	assert.deepEqual(zPath(cycleRows("G99 G88 X10 Y0 Z-10 R2 P2000 F100")), [10, 2, -10, 2]);
	assert.deepEqual(zPath(cycleRows("G98 G88 X10 Y0 Z-10 R2 P2000 F100")), [10, 2, -10, 10]);
	const { summary } = report("G99 G88 X10 Y0 Z-10 R2 P2000 F100");
	close(summary.dwellTimeSeconds, 2, "P2000");
	close(summary.cuttingTimeSeconds, 12 / 100 * 60, "one way at the feed");
	assert.equal(summary.unknownTimeRows, 0);
});

// p. 46 and p. 57-58.
test("G76 dwells at the bottom, and tapping at the bottom and again at R", () => {
	const dwells = block => report(block).rows.filter(row => row.type === "dwell").map(row => row.timeSeconds);
	assert.deepEqual(dwells("G99 G76 X10 Y0 Z-10 R2 Q1 P1000 F100"), [1]);
	assert.deepEqual(dwells("G99 G84 X10 Y0 Z-10 R2 P500 F100"), [0.5, 0.5]);
	assert.deepEqual(dwells("G98 G74 X10 Y0 Z-10 R2 P500 F100\nX20"), [0.5, 0.5, 0.5, 0.5]);
	assert.deepEqual(dwells("G99 G84 X10 Y0 Z-10 R2 F100"), []);
});

// p. 41.
test("K or L repeats a cycle: along the step in G91, at the same place in G90", () => {
	const ends = block => cycleRows(block).map(row => [row.end.x, row.end.y, row.end.z]);
	for (const count of ["K3", "L3"]) {
		assert.deepEqual(ends(`G91 G99 G81 X10. Y5. Z-12. R-8. F100 ${count}`), [
			[10, 5, 10], [10, 5, 2], [10, 5, -10], [10, 5, 2],
			[20, 10, 2], [20, 10, -10], [20, 10, 2],
			[30, 15, 2], [30, 15, -10], [30, 15, 2]
		], count);
	}
	const { summary } = report("G91 G98 G81 X10. Z-12. R-8. F100 K3");
	close(summary.cuttingTimeSeconds, 3 * 12 / 100 * 60, "three holes");
	close(summary.rapidTimeSeconds, 3 * (10 + 8 + 20) / 600 * 60, "over, down to R, and back to the initial level");
	assert.deepEqual(ends("G99 G81 X10 Y0 Z-10 R2 F100 K2"), [[10, 0, 10], [10, 0, 2], [10, 0, -10], [10, 0, 2], [10, 0, -10], [10, 0, 2]]);
	// K counts for its own block only.
	assert.equal(cycleRows("G91 G99 G81 X10. Z-12. R-8. F100 K3\nX10.").filter(row => row.lineNumber === 4 && row.motionCode === 1).length, 1);
	for (const [word, reason] of [["K1.5", /whole number/], ["K-2", /whole number/], ["K5000", /more than 1000 holes/], ["A90. K2", /rotary axis/]]) {
		const result = report(`G91 G99 G81 X10. Z-12. R-8. F100 ${word}`);
		assert.match(result.rows.filter(row => row.type === "other").flatMap(row => row.warnings).join(" "), reason, word);
		assert.equal(result.summary.cuttingTimeSeconds, 0, word);
	}
});

test("K0 or L0 stores the cycle: no hole, no time, and the tool stays", () => {
	const options = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 6000 };
	for (const [start, repeat] of [["G99 G81 Z-10. R2. F100.", "K0"], ["G98 G83 Z-10. R2. Q3. F100.", "L0"], ["G98 G87 Z-10. R2. Q1. F100.", "K0"]]) {
		const source = `G21 G17 G90 G94 G54\nG0 X0 Y0 Z50.\n${start} ${repeat}\nX10. Y10.\nG80\nM30`;
		const rows = motion.analyzeVisionRange(makeDocument(source), undefined, options).rows;
		assert.deepEqual(rows.filter(row => row.lineNumber === 3), [], start);
		assert.ok(rows.some(row => row.lineNumber === 4 && (row.type === "motion" || row.type === "cycle")));
		const timed = motion.analyzeChronobladeRange(makeDocument(source), undefined, options);
		assert.deepEqual(timed.rows.filter(row => row.lineNumber === 3), []);
		if (!start.includes("G87")) {
			assert.equal(timed.summary.unknownTimeRows, 0);
			assert.deepEqual(rows.find(row => row.lineNumber === 4).start, { x: 0, y: 0, z: 50 }, "the way to the first hole starts where the tool was");
		}
	}
	const [row, ...others] = motion.analyzeVisionRange(makeDocument("G21 G17 G90 G94 G54\nG0 X0 Y0 Z50.\nG99 G81 X5. Y5. Z-10. R2. F100. K0\nM30"), undefined, options).rows.filter(({ lineNumber }) => lineNumber === 3);
	assert.deepEqual([others.length, row.start.z, row.end.z], [0, 50, 50], "with a position too, nothing is drilled");
	assert.match(row.warnings.join(" "), /K0 drills no hole\. KAIJU can't tell whether the tool goes to this position\./);
});

// ---- Rotary axes on a mill ---------------------------------------------------
const rotaryOptions = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 6000 };
const rotaryReport = (source, options = rotaryOptions) => motion.analyzeChronobladeRange(makeDocument(`G21 G17 G90 G94 G54\n${source}`), undefined, options);
const rotaryRows = (source, options) => rotaryReport(source, options).rows.filter(row => /rotary move$/.test(row.instruction));
const listRotary = (source, options) => rotaryRows(source, options).map(row => `${row.lineNumber} ${row.instruction} ${Number.isNaN(row.timeSeconds) ? "?" : row.timeSeconds}`);

test("indexing a rotary axis under a cycle drills a hole each time", () => {
	for (const axis of ["A", "B", "C"]) {
		const source = `G0 X5. Y0 Z50.\nG98 G81 X10. Y0 Z-5. R2. F100\n${axis}90.\n${axis}180.\nG80\n${axis}0.`;
		const holes = motion.analyzeVisionRange(makeDocument(`G90\n${source}`), undefined, rotaryOptions).rows.filter(row => row.cycleId && row.motionCode === 1);
		assert.deepEqual(holes.map(row => [row.lineNumber, row.end.x, row.end.z]), [[3, 10, -5], [4, 10, -5], [5, 10, -5]], axis);
		assert.deepEqual(listRotary(source), [`4 ${axis}90. rotary move ?`, `5 ${axis}180. rotary move ?`, `7 ${axis}0. rotary move ?`], axis);
	}
});

test("a rotary cut on a mill counts a degree as a millimetre of feed, and a rapid one isn't timed", () => {
	const source = "G0 X0. Y0. A0.\nZ5.\nG1 Z-1. F200.\nA360. F500.\nG1 X50. A3600. F500.\nG0 Z50.\nG0 A0.";
	const report = rotaryReport(source);
	assert.deepEqual(listRotary(source), [`5 A360. rotary move ${360 / 500 * 60}`, "8 A0. rotary move ?"]);
	assert.equal(report.summary.unknownTimeRows, 1);
	const both = report.rows.filter(row => row.lineNumber === 6);
	assert.deepEqual(both.map(row => [row.instruction, row.distance, row.timeSeconds]), [["G1", 50, Math.hypot(50, 3240) / 500 * 60]], "one time for the block, and X's own distance");
	assert.match(both[0].warnings.join(" "), /A3600\. is timed, but KAIJU doesn't draw/);
	assert.ok(Math.abs(report.summary.cuttingTimeSeconds - 1.8 - 43.2 - both[0].timeSeconds) < 1e-9);
	assert.equal(motion.estimateMotionAtLine(makeDocument(`G21 G17 G90 G94 G54\n${source}`), 5, { code: 1 }, rotaryOptions).timeSeconds, both[0].timeSeconds, "Sense gives the same time");
});

test("a rotary cut follows the machine's rotary feed interpretation", () => {
	const source = "G0 X0. Y0. A0.\nG1 A60. F600.\nX80. A120.\nX80. A180.\nG91 A-60. B80.";
	const times = options => rotaryReport(source, { ...rotaryOptions, ...options }).rows.map(row => `${row.lineNumber} ${row.instruction} ${Number.isNaN(row.timeSeconds) ? "?" : row.timeSeconds}`);
	assert.deepEqual(times({}), ["3 A60. rotary move 6", "4 G1 10", "5 G1 6", "6 A-60. B80. rotary move 10"], "a step is known wherever it starts");
	assert.deepEqual(times({ rotaryFeedRule: "scaledDegrees", rotaryFeedScale: 0.5 }).slice(0, 1), ["3 A60. rotary move 3"]);
	assert.deepEqual(times({ rotaryFeedRule: "linearOnly" }), ["3 A60. rotary move ?", "4 G1 8", "5 G1 0", "6 A-60. B80. rotary move ?"]);
	assert.deepEqual(times({ rotaryFeedRule: "physical" }), ["3 A60. rotary move ?", "4 A120. rotary move ?", "4 G1 8", "5 A180. rotary move ?", "5 G1 0", "6 A-60. B80. rotary move ?"]);
	assert.deepEqual(listRotary("G0 X0. Y0.\nG1 B80. F100."), ["3 B80. rotary move ?"], "where B starts isn't known");
	assert.match(rotaryRows(source, { ...rotaryOptions, rotaryFeedRule: "physical" })[0].warnings[0], /doesn't know the radius/);
	assert.deepEqual(rotaryReport("G0 X0. Y0. A0.\nG2 X10. A90. I5. F100.").rows.map(row => row.instruction), ["A90. rotary move", "G2"]);
});

test("an A repeated without a change adds nothing", () => {
	assert.deepEqual(listRotary("G0 X0. Y0. A0.\nZ5. A0.\nG1 Z-1. F200. A0.\nX10. A0.\nG0 Z5.\nX20. A45.\nZ2. A45."), ["7 A45. rotary move ?"]);
	assert.deepEqual(listRotary("G0 X0. Y0. A0.\nG91 A0.\nX5. A0.\nA10.\nG90 A10."), ["5 A10. rotary move ?"], "steps");
});

test("inverse time gives a rotary block its time", () => {
	assert.deepEqual(listRotary("G0 X0. Y0. A0.\nG93 G1 X10. A90. F2.\nA360. F.5\nA0.\nG94 G0 A20."), ["4 A360. rotary move 120", "5 A0. rotary move ?", "6 A20. rotary move ?"]);
	assert.equal(rotaryReport("G0 X0. Y0. A0.\nG93 G1 X10. A90. F2.\nA360. F.5").summary.totalTimeSeconds, 150);
	assert.match(rotaryRows("G0 X0. Y0. A0.\nG93 G1 A90.")[0].warnings[0], /G93 needs an F in each block/);
});

test("only a block that moves turns a rotary axis", () => {
	assert.deepEqual(listRotary("G0 X0. Y0. A0.\nG65 P9000 A90. B2. C3.\nG10 L2 P1 A90.\nG52 A10.\nG92 A0.\nM98 P1000 A5.\nG4 P100"), []);
	assert.deepEqual(listRotary("G0 X0. Y0. Z0. A0.\nG91 G28 Z0. A0.\nG90 G0 A0.\nX5. A0."), ["3 A0. rotary move ?", "4 A0. rotary move ?"], "home isn't known in the work frame");
	assert.deepEqual(listRotary("G0 X0. Y0. A0.\n#1=30\nA[#1*3]\nA#2"), ["4 A90 rotary move ?", "5 A#2 rotary move ?"]);
	const lathe = { ...rotaryOptions, machineMode: "latheDiameter", xAxisMode: "diameter", defaultFeedMode: "perRev" };
	assert.deepEqual(listRotary("G0 X50. Z5.\nC90.\nG1 X40. A30. F0.2", lathe), [], "a lathe's C is drawn and timed");
});
