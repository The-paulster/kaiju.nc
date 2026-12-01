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

test("a peck cycle without a usable Q is reported, not guessed", () => {
	for (const block of ["G99 G83 X10 Y0 Z-10 R2 F100", "G99 G83 X10 Y0 Z-10 R2 Q0 F100", "G99 G83 X10 Y0 Z-1000 R2 Q0.5 F100"]) {
		const result = report(block);
		assert.equal(result.summary.unknownTimeRows, 1, block);
		assert.match(result.rows.at(-1).warnings.join(" "), /positive Q|more than 1000 pecks/, block);
	}
});

test("G87 and G88 stay depth markers; every other mill cycle is simulated", () => {
	for (const entry of cycles.getCannedCycles("mill")) {
		const expected = ["cycle.mill.fanuc.backBoring", "cycle.mill.fanuc.manualBoring"].includes(entry.id) ? "Depth marker only" : "Simulated (G17, G90)";
		assert.equal(entry.support, expected, entry.id);
	}
});
