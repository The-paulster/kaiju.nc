// Property tests: random and real programs must never crash or hang any
// consumer, and Format Document must be idempotent and keep the toolpath.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
const { inspectOrphanMacros } = require("../src/MetaMacroInspection");
const { decomposeDocument } = require("../src/kaijuDecomposition");

const stored = new Map();
machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback, update: async (key, value) => stored.set(key, value) } });

// A small deterministic generator, so a failure always reproduces.
function makeRandom(seed) {
	let state = seed;
	const next = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
	return { next, pick: items => items[Math.floor(next() * items.length)] };
}

const NUMBERS = ["0", "1", "-1", "10.", "-.5", ".", "-", "1e3", "999999999", "0.0001", "#1", "#[#2]", "[#1+2]", "[1/0]", "[", "]", "#", "#-1", "#99999", "NaN", ""];
const G_CODES = ["0", "1", "2", "3", "17", "18", "19", "20", "21", "28", "41", "43", "52", "54", "68", "73", "76", "81", "82", "83", "84", "85", "89", "90", "91", "92", "94", "95", "96", "1.5", ""];
const FRAGMENTS = ["WHILE [#1 LT 3] DO1", "END1", "IF [#1 EQ 1] GOTO10", "GOTO#1", "IF [#2 GT #1] THEN #1=1", "ELSE", "ENDIF", "N10", "M30", "M99",
	"M98 P10", "(", ")", "(comment", "<", ">", ";", "%", "O1", "/", "DO2", "END2", "IF [", "[[[", "]]]", "#3000=1(ALARM)", "G10 L2 P1 X", "M6 T1",
	"G65 P1", ",R2.", ",C1.", "IF[#1EQ1]GOTO10", "#1=ATAN[1]/[0]", "#2=FIX[-1.5]"];

function randomProgram(random) {
	const atoms = [
		() => "G" + random.pick(G_CODES),
		() => random.pick("XYZIJKRFSTPQHDUWCLN".split("")) + random.pick(NUMBERS),
		() => "#" + random.pick(["1", "2", "100", "[#1]", ""]) + "=" + random.pick(NUMBERS),
		() => random.pick(FRAGMENTS)
	];
	const lineCount = 1 + Math.floor(random.next() * 25);
	return Array.from({ length: lineCount }, () => {
		const wordCount = 1 + Math.floor(random.next() * 5);
		return Array.from({ length: wordCount }, () => random.pick(atoms)()).join(random.next() < 0.8 ? " " : "");
	}).join("\n");
}

test("random programs never crash or hang any consumer", { timeout: 60000 }, async () => {
	const random = makeRandom(42);
	const failures = [];
	for (let index = 0; index < 250; index++) {
		const text = randomProgram(random);
		const document = makeDocument(text, { uri: `fuzz-${index}.nc` });
		await machine.setMachineMode(document, random.pick(["mill", "latheDiameter", "latheRadius"]));
		await machine.setGCodeDialect(document, random.pick(["fanucIso", "dmgMori"]));
		const started = Date.now();
		const steps = {
			trace: () => buildExecutionTrace(document, { includeExecutionEntries: true, includeDecompositionData: true, includePlaybackData: true }),
			vision: () => {
				const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
				motion.analyzeVisionRange(document, undefined, { ...getVisionOptions(document), executionTrace });
				motion.analyzeVisionRange(document, undefined, getVisionOptions(document));
			},
			chronoblade: () => motion.analyzeChronobladeRange(document, undefined, getChronobladeOptions(document)),
			alert: () => updateDiagnostics(document, { set() {}, delete() {} }),
			format: () => {
				const options = getFormattingOptions(document, {});
				const once = formatDocumentText(text, options);
				assert.equal(formatDocumentText(once, options), once, "formatting twice changes nothing");
			},
			orphans: () => inspectOrphanMacros(document),
			decomposition: () => decomposeDocument(document, { promptForUnknownMacros: false }),
			statusBar: () => {
				for (let line = 0; line < document.lineCount; line++) motion.getModalStateAtLine(document, line, getVisionOptions(document));
			}
		};
		for (const [name, run] of Object.entries(steps)) {
			try {
				await run();
			} catch (error) {
				failures.push(`${name} on program ${index}: ${error.message}\n${text}`);
			}
		}
		const elapsed = Date.now() - started;
		if (elapsed > 3000) failures.push(`program ${index} took ${elapsed} ms\n${text}`);
	}
	assert.deepEqual(failures.slice(0, 3), []);
});

// The path the program draws: every motion row's end point, rounded.
function toolpath(text, mode) {
	const document = makeDocument(text, { uri: `path-${mode}.nc` });
	return machine.setMachineMode(document, mode)
		.then(() => machine.setGCodeDialect(document, "fanucIso"))
		.then(() => {
			const options = getVisionOptions(document);
			const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
			return motion.analyzeVisionRange(document, undefined, { ...options, executionTrace }).rows
				.filter(row => row.type === "motion" && row.points && row.points.length)
				.map(row => {
					const point = row.points[row.points.length - 1];
					return [point.x, point.y, point.z].map(value => Math.round(value * 1e6) / 1e6).join(",");
				});
		});
}

test("Format Document is idempotent and keeps the toolpath of every example", { timeout: 60000 }, async () => {
	const examples = fs.readdirSync(path.join(__dirname, "..", "examples")).filter(name => name.endsWith(".nc"))
		.map(name => [name, fs.readFileSync(path.join(__dirname, "..", "examples", name), "utf8"), /^0[125]/.test(name) ? "latheDiameter" : "mill"]);
	const extra = [
		["precision", "G90 G0 X0 Y0 Z0\nG1 X1.23456 Y-0.0004 F100\nG1 X.5\nG1 X-.25\nG1 X1.\n", "mill"],
		["macro mix", "#1=1.5\nG90 G0 X0 Y0 Z0\nG1 X#1 Y[#1*2] F100\nG1 X[#1+.5]\n", "mill"],
		["comments", "G90 G0 X0 Y0 Z0 (X99.)\nG1 X1 F100 (NOTE: Y 2.5 (nested))\nG1 Y1\n", "mill"],
		["whole-number words", "G90 G0 X0 Y0 Z0\nG1 X10 F100 S1000 M3\nG4 P500\nT1 M6\nG1 Y10\nM98 P1000\nN10 G1 X5\n", "mill"],
		["arcs", "G90 G17 G0 X0 Y10 Z0\nG2 X10 Y0 I0 J-10 F100\nG3 X0 Y10 R10\n", "mill"],
		["cycles", "G90 G17 G0 X0 Y0 Z10\nG99 G83 X10 Y0 Z-10 R2 Q4 F100\nX20 K2\nG80\n", "mill"],
		["corners", "G90 G17 G0 X0 Y0 Z0\nG1 X10 ,R2 F100\nG2 X20 Y10 R10 ,R1\n", "mill"]
	];
	const optionSets = [
		{ decimalPlaces: 3, addMissingDecimal: true },
		{ decimalPlaces: 1, addMissingDecimal: true },
		{ decimalPlaces: 4, addMissingDecimal: false, autoSemicolon: true }
	];
	for (const [name, text, mode] of [...examples, ...extra]) {
		const before = await toolpath(text, mode);
		assert.ok(before.length > 0, `${name} draws a toolpath, so the comparison means something`);
		for (const settings of optionSets) {
			const options = getFormattingOptions(makeDocument(text), settings);
			const once = formatDocumentText(text, options);
			assert.equal(formatDocumentText(once, options), once, `${name}: formatting twice changes nothing (${JSON.stringify(settings)})`);
			assert.deepEqual(await toolpath(once, mode), before, `${name}: formatting keeps the toolpath (${JSON.stringify(settings)})`);
		}
	}
});
