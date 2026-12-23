const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const trace = require("../src/MetaExecutionTrace");
const motion = require("../src/MetaMotionEngine");
const { getSenseExecution, selectOccurrence } = require("../src/kaijuSense/occurrence");

const options = { machineMode: "mill", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute" };

async function traced(source, uri) {
	const document = makeDocument(source, { uri });
	configurationValues.set("kaijuNC.trace.debounceMs", 50);
	trace.scheduleExecutionTrace(document);
	configurationValues.delete("kaijuNC.trace.debounceMs");
	for (let tries = 0; tries < 1000; tries++) {
		const state = trace.getExecutionTrace(document);
		if (state && state.status !== "running") return document;
		await new Promise(resolve => setTimeout(resolve, 10));
	}
	throw new Error("trace didn't finish");
}

const hover = (document, line) => motion.estimateMotionAtLine(document, line, { code: 1 }, options, getSenseExecution(document, line).execution);
const distanceCode = (document, line) => motion.getModalStateAtLine(document, line, options, getSenseExecution(document, line).execution)
	.modalGroups.map(group => group.code);

test("code skipped by GOTO or an untaken IF doesn't affect hover or status", async () => {
	for (const skip of ["GOTO 10\nG91 G0 X50.\nN10", "IF [1 EQ 2] THEN G91", "IF [1 EQ 2] THEN\nG91 G0 X50.\nENDIF"]) {
		const source = `G90 G0 X1. Y0. Z0.\n${skip}\nG1 X5. F100.\nM30`;
		const document = await traced(source, `skip-${skip}.nc`);
		const line = source.split("\n").length - 2;
		assert.equal(hover(document, line).start.x, 1, skip);
		assert.equal(hover(document, line).end.x, 5, skip);
		assert.ok(distanceCode(document, line).includes("G90"), skip);
	}
});

test("a line reached by a backward jump uses the state it was jumped to with", async () => {
	const document = await traced("G90 G0 X0. Y0. Z0.\nGOTO 20\nN10 G1 X3. F100.\nM30\nN20 G0 X9.\nGOTO 10", "backward.nc");
	assert.equal(hover(document, 2).start.x, 9);
});

const LOOP = "G90 G0 X0. Y0. Z0.\n#1=0\nWHILE [#1 LT 3] DO1\n#1=#1+1\nG1 X[#1*10] F100.\nEND1\nG1 X[#1*10+1] Y1.\nM30";

test("a looped line shows its first occurrence unless another is selected", async () => {
	const document = await traced(LOOP, "loop.nc");
	const shown = () => { const { occurrence, count, note } = getSenseExecution(document, 4); return [occurrence, count, note]; };
	assert.deepEqual(shown(), [0, 3, undefined]);
	assert.deepEqual([hover(document, 4).start.x, hover(document, 4).end.x], [0, 10]);
	selectOccurrence(document, 4, 2);
	assert.deepEqual(shown(), [2, 3, undefined]);
	assert.deepEqual([hover(document, 4).start.x, hover(document, 4).end.x], [20, 30]);
	selectOccurrence(document, 4, 0);
	assert.equal(hover(document, 4).end.x, 10);
	assert.equal(hover(document, 6).start.x, 30, "after the loop");
	selectOccurrence(document, 4, 1);
	document.version++;
	assert.equal(getSenseExecution(document, 4).execution, undefined, "a stale trace isn't used");
});

test("header defaults and assumed zeros match Trace; unreached lines say so", async () => {
	const document = await traced("(#100 [@3.000])\nG90 G0 X0. Y0. Z0.\n#2=#100+#5\nG1 X#2 F100.\nM30\nG1 X9.", "defaults.nc");
	assert.equal(hover(document, 3).end.x, 3);
	assert.deepEqual(getSenseExecution(document, 5), { execution: undefined, note: "Not reached by Trace; read top to bottom" });
});

test("execution-order motion matches Vision's traced rows on every occurrence", async () => {
	const document = await traced(LOOP, "vision-match.nc");
	const detailed = trace.getDetailedExecutionTrace(document, { includeExecutionEntries: true });
	const rows = motion.analyzeChronobladeRange(document, undefined, { ...options, executionTrace: detailed }).rows
		.filter(row => row.lineNumber === 5 && Number.isFinite(row.distance));
	assert.equal(rows.length, 3);
	rows.forEach((row, occurrence) => {
		selectOccurrence(document, 4, occurrence);
		assert.ok(Math.abs(hover(document, 4).distance - row.distance) < 1e-9);
	});
});

test("a macro's value after any occurrence is the one Trace ran with", async () => {
	const source = "#1=0\n#2=0\nWHILE [#1 LT 30] DO1\n#1=#1+1\nIF [#1 GT 20] THEN #2=#2+#1 ELSE #2=#1*2\nG1 X#2 F100.\nEND1\nM30";
	const document = await traced(source, "macro-values.nc");
	const state = trace.getExecutionTrace(document);
	const valueAt = (line, macro, occurrence) => motion.getMacroValueAtLine(document, line, macro, options, getSenseExecution(document, line, occurrence).execution);
	for (const line of [3, 4, 5]) {
		for (const macro of ["#1", "#2"]) {
			const history = trace.getMacroHistory(state, line, macro);
			if (!history) continue;
			history.first.forEach((value, index) => assert.equal(valueAt(line, macro, index), value));
			history.last.forEach((value, index) => assert.equal(valueAt(line, macro, 25 + index), value));
		}
	}
	assert.deepEqual([valueAt(5, "#2", 12), valueAt(5, "#2", 20)], [26, 61]);
	assert.ok(Number.isNaN(valueAt(5, "#3", 0)));
});

test("a long loop is walked in slices and gives the same state", async () => {
	const source = "G90 G0 X0. Y0. Z0.\n#1=0\nWHILE [#1 LT 30000] DO1\n#1=#1+1\nG1 X#1 F100.\nEND1\nG91 G1 X1.\nM30";
	const document = await traced(source, "long.nc");
	const { execution } = getSenseExecution(document, 6);
	let slices = 1;
	while (!motion.advancePathWalk(document, options, "motion", execution, 5)) slices++;
	assert.ok(slices > 3, `${slices} slices`);
	const sliced = hover(document, 6);
	assert.deepEqual([sliced.start.x, sliced.end.x], [30000, 30001]);
	selectOccurrence(document, 4, 14999);
	assert.equal(hover(document, 4).end.x, 15000);
});

test("the hover provider shows the count and selected occurrence", async () => {
	const vscode = require("vscode");
	const { Hover } = vscode;
	vscode.Hover = class { constructor(contents) { this.contents = contents; } };
	try {
		const { provideKaijuSenseHover } = require("../src/kaijuSense/hover");
		const document = await traced(LOOP, "provider.nc");
		const read = async () => (await provideKaijuSenseHover(document, { line: 4, character: 1 })).contents.value;
		assert.match(await read(), /<samp>1\/3<\/samp>/);
		selectOccurrence(document, 4, 1);
		assert.match(await read(), /<samp>2\/3<\/samp>[\s\S]*>10\.000<[\s\S]*>20\.000</);
	} finally {
		vscode.Hover = Hover;
	}
});

test("a macro is zero only from the line where Trace assumes it, as in Vision", async () => {
	for (const later of ["#3=#2+1.", "IF[#2 LT 1.] GOTO 20\nN20"]) {
		const document = await traced(`G90 G54 G0 X0. Y0. Z5.\nG1 X10. Z#2 F100.\n${later}\nG1 Z#2\nM30`, `assumed-${later}.nc`);
		assert.equal(hover(document, 1).end.z, 5, later);
		assert.match(hover(document, 1).warnings.join(), /Could not resolve Z#2/, later);
		assert.equal(hover(document, document.lineCount - 2).end.z, 0, later);
	}
	const loop = await traced("G90 G0 X0. Y0. Z5.\n#1=0\nWHILE[#1 LT 2]DO1\nG1 Z#5 F100.\n#1=#1+1\n#6=#5+1\nEND1\nM30", "assumed-loop.nc");
	assert.equal(hover(loop, 3).end.z, 5);
	selectOccurrence(loop, 3, 1);
	assert.equal(hover(loop, 3).end.z, 0);
});

test("a named macro has one value for each run of its line", async () => {
	const numbered = "(#100 = CURRENT X)\n#100=0\nWHILE[#100 LT 12]DO1\n#100=#100+1\nG1 X[#100+#100] F100.\nEND1\nM30";
	const named = numbered.replace(/(?<!\()#100/g, "#CURRENT_X").replace("+#CURRENT_X]", "+#100]");
	const states = [];
	for (const source of [numbered, named]) states.push(trace.getExecutionTrace(await traced(source, `named-${states.length}.nc`)));
	assert.equal(trace.getMacroHistory(states[0], 3, "#100").count, 12);
	assert.deepEqual([...states[1].lineMacroHistories], [...states[0].lineMacroHistories]);
});

test("the path keeps a modal macro call on from its G66 to its G67", async () => {
	const called = "O1\nG90 G54 G0 X0.\nG66 P4 X1.\nG0 X5.\nG67\nG0 X7.\nM30\nO4\nG1 Z-1. F100.\nM99";
	for (const source of [called, called.replace("P4", "P9011")]) {
		const document = await traced(source, `modal-${source.length}.nc`);
		assert.deepEqual([1, 2, 3, 4, 5].map(line => distanceCode(document, line).includes("G66")), [false, true, true, false, false], source);
	}
});
