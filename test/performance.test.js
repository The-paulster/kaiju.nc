// Generous time limits for the whole-program passes, so a large CAM program
// stays usable. Each pass is checked two ways: an absolute ceiling (about ten
// times a typical developer machine, for slow CI runners) and how its time
// grows from 5,000 to 20,000 lines (about 4x when linear; 16x would mean an
// accidental quadratic pass), which doesn't depend on the machine's speed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");

const MILL = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", samples: 96, rapidRate: 10000 };
const MAX_GROWTH = 10;

// A CAM-like milling program: arcs, macro depths and plenty of short moves.
function program(lineCount) {
	const lines = ["(#100 DEPTH {2.5})", "G90 G17 G21 G94", "T1 M6", "G43 H1 Z50.", "G0 X0. Y0. Z5.", "G1 Z-1. F500."];
	for (let index = 0; index < lineCount; index++) {
		lines.push(index % 10 === 0 ? `N${index + 10} G2 X${(index % 50) + 1}.000 Y${(index % 37) / 10} R30. F800.`
			: index % 7 === 0 ? `G1 Z-#100 X${index % 50}.5`
				: `G1 X${index % 50}.${index % 1000} Y${(index % 37) / 10}`);
	}
	lines.push("M30");
	return lines.join("\n");
}

let documentCount = 0;
const documentOf = text => makeDocument(text, { uri: `performance-${documentCount++}.nc` });

const PASSES = {
	"Trace": { limitMs: 2000, run: text => buildExecutionTrace(documentOf(text), { includeExecutionEntries: true }) },
	"Alert": { limitMs: 6000, run: text => updateDiagnostics(documentOf(text), { set() {}, delete() {} }) },
	"Vision": { limitMs: 6000, run: text => motion.analyzeVisionRange(documentOf(text), undefined, MILL) },
	"Chronoblade": { limitMs: 5000, run: text => motion.analyzeChronobladeRange(documentOf(text), undefined, MILL) },
	"Format Document": { limitMs: 5000, run: text => formatDocumentText(text, getFormattingOptions(makeDocument(""), {})) }
};

const small = program(5000);
const large = program(20000);

for (const [name, pass] of Object.entries(PASSES)) {
	test(`${name} handles a 20,000-line program in time and scales linearly`, t => {
		pass.run(program(500));
		const timed = text => {
			const started = performance.now();
			pass.run(text);
			return performance.now() - started;
		};
		const smallMs = timed(small);
		const largeMs = timed(large);
		t.diagnostic(`${name}: 5,000 lines ${smallMs.toFixed(0)} ms, 20,000 lines ${largeMs.toFixed(0)} ms`);
		assert.ok(largeMs < pass.limitMs, `${name} took ${largeMs.toFixed(0)} ms on 20,000 lines (limit ${pass.limitMs} ms)`);
		if (smallMs > 20) assert.ok(largeMs / smallMs < MAX_GROWTH, `${name} grew ${(largeMs / smallMs).toFixed(1)}x for 4x the lines`);
	});
}
