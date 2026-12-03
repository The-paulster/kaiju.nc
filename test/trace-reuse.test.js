const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const trace = require("../src/MetaExecutionTrace");

// One document object whose text changes, as in VS Code.
function makeEditable(source, uri) {
	let current = makeDocument(source, { uri });
	const document = {
		languageId: "gcode", version: 1, fileName: uri, uri: { toString: () => uri },
		get lineCount() { return current.lineCount; },
		lineAt: index => current.lineAt(index),
		getText: range => current.getText(range),
		edit(next) { current = makeDocument(next, { uri }); document.version++; }
	};
	return document;
}

async function settle(document) {
	trace.scheduleExecutionTrace(document);
	for (let tries = 0; tries < 400; tries++) {
		const state = trace.getExecutionTrace(document);
		if (state && state.status !== "running") return state;
		await new Promise(resolve => setTimeout(resolve, 10));
	}
	throw new Error("trace didn't finish");
}

async function withObserver(document, getSignature, body) {
	const log = { starts: 0, finishes: 0 };
	const observer = trace.addTraceObserver(candidate => {
		if (candidate !== document) return undefined;
		log.starts++;
		return { visitLine() {}, finish() { log.finishes++; } };
	}, { getSignature });
	configurationValues.set("kaijuNC.trace.debounceMs", 50);
	try {
		await body(log);
	} finally {
		observer.dispose();
		
		configurationValues.delete("kaijuNC.trace.debounceMs");
	}
}

const SOURCE = "(#100 = DIA {3.000})\nG0 X0\n#1=#100\nG1 X#1 F100.\nM30";

test("an unchanged document keeps its finished trace", async () => {
	const document = makeEditable(SOURCE, "reuse-same.nc");
	await withObserver(document, () => "", async log => {
		const first = await settle(document);
		trace.scheduleExecutionTrace(document);
		assert.equal(trace.getExecutionTrace(document), first, "no return to running");
		trace.scheduleExecutionTrace(document, { force: true });
		assert.equal(trace.getExecutionTrace(document).status, "running", "force still retraces");
		await settle(document);
		assert.equal(log.starts, 2);
	});
});

test("comment and trailing-blank edits reuse the result; code, columns and header values don't", async () => {
	const document = makeEditable(SOURCE, "reuse-comment.nc");
	await withObserver(document, () => "", async log => {
		await settle(document);
		document.edit(SOURCE.replace("G0 X0", "G0 X0   (rapid to start)"));
		const reused = await settle(document);
		assert.equal(reused.version, document.version);
		assert.equal(log.starts, 1, "a comment doesn't rerun the program");
		document.edit(SOURCE.replace("G0 X0", "  G0 X0"));
		await settle(document);
		assert.equal(log.starts, 2, "moved columns rerun");
		document.edit(SOURCE.replace("G0 X0", "G0 X1"));
		await settle(document);
		assert.equal(log.starts, 3, "changed code reruns");
		document.edit(SOURCE.replace("G0 X0", "G0 X1").replace("{3.000}", "{4.000}"));
		const header = await settle(document);
		assert.equal(log.starts, 4, "a header default is an input");
		assert.deepEqual(trace.getMacroHistory(header, 2, "#1").values, [4]);
		document.edit(SOURCE.replace("G0 X0", "G0 X1\n(new line)").replace("{3.000}", "{4.000}"));
		await settle(document);
		assert.equal(log.starts, 5, "an added line moves everything below it");
	});
});

test("where a skip move's comment says the probe touches is an input", async () => {
	const source = "G0 X50.\nG31 X-10. F100. (TOUCH {-3.})\n#1=#5061\nM30";
	const document = makeEditable(source, "reuse-touch.nc");
	await withObserver(document, () => "", async log => {
		const first = await settle(document);
		document.edit(source.replace("M30", "M30 (END)"));
		await settle(document);
		assert.equal(log.starts, 1);
		document.edit(source.replace("-3.", "-4."));
		const second = await settle(document);
		assert.equal(log.starts, 2);
		assert.deepEqual([first, second].map(state => trace.getMacroHistory(state, 2, "#1").values), [[-3], [-4]]);
	});
});

test("a changed observer or trace setting reruns without force", async () => {
	const document = makeEditable(SOURCE, "reuse-settings.nc");
	let signature = "a";
	await withObserver(document, () => signature, async log => {
		await settle(document);
		signature = "b";
		await settle(document);
		assert.equal(log.starts, 2);
		configurationValues.set("kaijuNC.trace.maxExecutionSteps", 2);
		try {
			assert.equal((await settle(document)).status, "capped");
		} finally {
			configurationValues.delete("kaijuNC.trace.maxExecutionSteps");
		}
		assert.equal((await settle(document)).status, "ready");
	});
});

const LOOP = "#1=0\nWHILE[#1LT60000]DO1\nG1 X#1 F100.\n#1=#1+1\nEND1\nM30";

test("a long passive run yields between slices and gives the same result as a direct run", async () => {
	const document = makeEditable(LOOP, "slices.nc");
	await withObserver(document, () => "", async log => {
		let turns = 0;
		const ticker = setInterval(() => turns++, 1);
		const live = await settle(document);
		clearInterval(ticker);
		const direct = trace.buildExecutionTrace(document);
		assert.equal(live.steps, direct.steps);
		assert.equal(live.status, direct.status);
		assert.deepEqual([...live.lineMacroHistories], [...direct.lineMacroHistories]);
		assert.equal(log.finishes, 1);
		assert.ok(turns > 5, `other work ran ${turns} times`);
	});
});

test("an edit part-way through a run abandons it", async () => {
	const document = makeEditable(LOOP, "abandon.nc");
	await withObserver(document, () => "", async log => {
		trace.scheduleExecutionTrace(document);
		while (!log.starts) await new Promise(resolve => setImmediate(resolve));
		document.edit("G0 X1.\nM30");
		const result = await settle(document);
		assert.equal(result.version, 2);
		assert.equal(result.steps, 2);
		assert.equal(log.finishes, 1, "the abandoned run reports nothing");
	});
});

test("reports share one detailed trace until the document, inputs or needed data change", () => {
	const document = makeEditable(SOURCE, "detailed.nc");
	const full = trace.getDetailedExecutionTrace(document, { includePlaybackData: true, includeDecompositionData: true });
	assert.equal(trace.getDetailedExecutionTrace(document, { includeDecompositionData: true, initialMacroValues: {} }), full);
	assert.equal(trace.getDetailedExecutionTrace(document, { includePlaybackData: true }), full);
	const other = trace.getDetailedExecutionTrace(document, { includeDecompositionData: true, initialMacroValues: { "#5": 1 } });
	assert.notEqual(other, full);
	const playback = trace.getDetailedExecutionTrace(document, { includePlaybackData: true, initialMacroValues: { "#5": 1 } });
	assert.notEqual(playback, other, "missing data isn't reused");
	document.edit(SOURCE.replace("G0 X0", "G0 X0 (note)"));
	assert.notEqual(trace.getDetailedExecutionTrace(document, { includePlaybackData: true, initialMacroValues: { "#5": 1 } }), playback);
});
