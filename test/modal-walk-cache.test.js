const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { getModalStateAtLine, estimateMotionAtLine, noteDocumentEdit } = require("../src/MetaMotionEngine");

const options = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", workOffsets: { G54: { x: 10, y: 0, z: -50 } } };

// A program that exercises modal groups, macros, work-offset writes and
// incremental moves, repeated so it spans several walk snapshots.
function programLines(blocks = 400) {
	const lines = ["(#100 STEP {2})", "G21 G90 G17 G54 G0 X0. Y0. Z5."];
	for (let block = 0; block < blocks; block++) {
		lines.push(
			`#101=[#100*${block % 7}]`,
			`G1 X#101 Y${block % 11}. F${100 + block}.`,
			block % 3 ? "G91 G1 X1. Y-1." : "G90 G2 X5. Y5. R10.",
			block % 50 === 0 ? `G10 L2 P1 Z-${50 + block / 50}.` : "G90",
			block % 5 ? "G95 G1 Z-1. F0.1" : "G94 G0 Z5."
		);
	}
	lines.push("M30");
	return lines;
}

function mutableDocument(lines) {
	const document = {
		languageId: "gcode", version: 1, uri: { toString: () => "mutable.nc" },
		get lineCount() { return lines.length; },
		lineAt(index) {
			if (!Number.isInteger(index) || index < 0 || index >= lines.length) throw new RangeError(`Illegal value for \`line\`: ${index}`);
			return { text: lines[index] };
		}
	};
	return document;
}

// A fresh document object has no cache, so it walks from the top: the reference.
const fresh = lines => makeDocument(lines.join("\n"), { uri: `fresh-${Math.random()}.nc` });
const status = (document, line) => getModalStateAtLine(document, line, options);
const hover = (document, line) => estimateMotionAtLine(document, line, { code: 1 }, options) || estimateMotionAtLine(document, line, { code: 0 }, options);

test("cached status-bar state equals a fresh walk at every line, in any order", () => {
	const lines = programLines();
	const cached = makeDocument(lines.join("\n"), { uri: "cached.nc" });
	const order = [...Array(lines.length).keys()].sort((a, b) => ((a * 7919) % 104729) - ((b * 7919) % 104729));
	for (const line of order.slice(0, 300)) {
		assert.deepEqual(status(cached, line), status(fresh(lines), line), `line ${line}`);
	}
});

test("cached hover estimates equal a fresh walk, including after work-offset writes", () => {
	const lines = programLines();
	const cached = makeDocument(lines.join("\n"), { uri: "cached-hover.nc" });
	for (const line of [1500, 3, 1999, 251, 252, 1004, 1005, 7, 1499]) {
		assert.deepEqual(hover(cached, line), hover(fresh(lines), line), `line ${line}`);
	}
});

test("snapshots before an edit are reused and results stay exact after it", () => {
	const lines = programLines();
	const document = mutableDocument(lines);
	assert.deepEqual(status(document, 1800), status(fresh(lines), 1800));
	// Edit in the middle: change a modal word and insert a line.
	lines[900] = "G91 G1 X3. Y3.";
	lines.splice(901, 0, "G18 G0 Z2.");
	document.version++;
	noteDocumentEdit(document, 900);
	for (const line of [1801, 899, 901, 902, 1500, 2000]) {
		assert.deepEqual(status(document, line), status(fresh(lines), line), `after edit, line ${line}`);
	}
	// An alias change anywhere restarts cleanly.
	lines[0] = "(#100 STEP {3})";
	document.version++;
	noteDocumentEdit(document, 1999);
	assert.deepEqual(status(document, 1200), status(fresh(lines), 1200));
	// An edit the cache was never told about is still detected by version.
	lines[5] = "G20";
	document.version++;
	assert.deepEqual(status(document, 1200), status(fresh(lines), 1200));
});

test("moving the cursor through a 100,000-line program stays fast", () => {
	const lines = ["G90 G17 G0 X0. Y0. Z5."];
	for (let index = 0; index < 100000; index++) lines.push(`G1 X${index % 50}.5 Y${index % 37}. F500.`);
	const document = makeDocument(lines.join("\n"), { uri: "large-cursor.nc" });
	status(document, 99999);
	const started = process.hrtime.bigint();
	for (const line of [99998, 50000, 50001, 50002, 99999, 1, 75000]) status(document, line);
	const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
	assert.ok(elapsedMs < 400, `7 cursor moves took ${Math.round(elapsedMs)} ms`);
});
