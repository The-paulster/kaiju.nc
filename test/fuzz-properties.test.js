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
const { explainNumericExpression } = require("../src/MetaMacroEngine");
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

// Recursive FANUC Macro B grammar generator: produces nested arithmetic,
// conditions, loops, indirect macros, block skips, comments and corner words.
function randomNestedMacroProgram(random) {
	const int = n => Math.floor(random.next() * n);
	const chance = p => random.next() < p;
	const sp = () => chance(0.5) ? "" : " ";
	const expr = depth => {
		if (depth <= 0 || chance(0.35)) {
			return random.pick([
				() => `#${180 + int(20)}`,
				() => String(random.pick([0, 1, 2, -1, 0.5, ".25", "10.", -3.5, "1.5e-2", "1e2"])),
				() => `#[${180 + int(10)}+${int(5)}]`
			])();
		}
		const kind = int(5);
		if (kind === 0) return `[${expr(depth - 1)}${sp()}${random.pick(["+", "-", "*", "/", " MOD "])}${sp()}${expr(depth - 1)}]`;
		if (kind === 1) return `${random.pick(["SIN", "COS", "ABS", "ROUND", "FIX", "FUP"])}[${expr(depth - 1)}]`;
		if (kind === 2) return `ATAN[${expr(depth - 1)}]${sp()}/${sp()}[${expr(depth - 1)}]`;
		if (kind === 3) return `#[${expr(depth - 1)}]`;
		return `-${expr(depth - 1)}`;
	};
	const cond = depth => {
		const op = random.pick(["EQ", "NE", "GT", "GE", "LT", "LE"]);
		if (depth <= 0 || chance(0.5)) return `[${expr(1)}${sp()}${op}${sp()}${expr(1)}]`;
		return `[${cond(depth - 1)}${sp()}${random.pick(["AND", "OR", "XOR"])}${sp()}${cond(depth - 1)}]`;
	};

	const lines = ["G90 G17 G0 X0 Y0 Z0"];
	for (let i = 0; i < 3; i++) lines.push(`#${180 + i}=${random.pick(["1", "2.5", "10"])}`);
	const count = 3 + int(8);
	const doStack = [];
	for (let i = 0; i < count; i++) {
		const prefix = (chance(0.15) ? `N${10 + i * 10} ` : "") + (chance(0.15) ? `/${random.pick(["", "1", "2"])} ` : "");
		const comment = chance(0.2) ? ` ${random.pick(["(NOTE #180)", "(X10 (nested))"])}` : "";
		const kind = int(7);
		if (kind === 0) lines.push(`${prefix}#${180 + int(5)}=${expr(3)}${comment}`);
		else if (kind === 1) lines.push(`${prefix}G1 X${expr(2)} Y${expr(1)}${chance(0.25) ? `,R${random.pick(["1", "2.5"])}` : ""} F100${comment}`);
		else if (kind === 2) lines.push(`${prefix}G43.4 H01 Z${expr(1)}${comment}`);
		else if (kind === 3) lines.push(`${prefix}IF${sp()}${cond(2)}${sp()}THEN${sp()}#${180 + int(5)}=${expr(2)}${comment}`);
		else if (kind === 4 && doStack.length < 2) {
			const id = doStack.length + 1;
			doStack.push(id);
			lines.push(`${prefix}WHILE${sp()}${cond(2)}${sp()}DO${id}${comment}`);
			lines.push(`#180=#180+1`);
		} else if (kind === 5 && doStack.length) {
			lines.push(`${prefix}END${doStack.pop()}${comment}`);
		} else {
			lines.push(`${prefix}G1 X[SIN[30]+COS[60]] Y[1+[2*3]+4] F100${comment}`);
		}
	}
	while (doStack.length) lines.push(`END${doStack.pop()}`);
	lines.push("M30");
	return lines.join("\n");
}

test("recursive FANUC Macro B programs format idempotently without corrupting syntax or toolpaths", { timeout: 60000 }, async () => {
	const random = makeRandom(1337);
	const optionSets = [
		{ decimalPlaces: 3, addMissingDecimal: true, autoSemicolon: false, leadingWhitespace: "preserveTabs" },
		{ decimalPlaces: 3, addMissingDecimal: true, autoSemicolon: true, leadingWhitespace: "normalize" },
		{ decimalPlaces: 2, addMissingDecimal: false, autoSemicolon: false, leadingWhitespace: "preserve" }
	];
	for (let index = 0; index < 150; index++) {
		const text = randomNestedMacroProgram(random);
		const mode = random.pick(["mill", "latheDiameter"]);
		const settings = random.pick(optionSets);
		const document = makeDocument(text, { uri: `macro-fuzz-${index}.nc` });
		await machine.setMachineMode(document, mode);
		await machine.setGCodeDialect(document, "fanucIso");
		const options = getFormattingOptions(document, settings);
		const once = formatDocumentText(text, options);
		assert.equal(formatDocumentText(once, options), once, `macro program ${index}: idempotent`);
		assert.doesNotMatch(once, /^\s*(?:N\d+\s*)?\/\s*[1-9]\.\d+/m, `macro program ${index}: block skip kept intact`);
		assert.doesNotMatch(once, /,\s+[RC](?=[-+#.[\d])/i, `macro program ${index}: comma address kept intact`);
		assert.doesNotMatch(once, /\d[eE][-+]?\d+\.\d+/, `macro program ${index}: scientific notation kept intact`);
		if (index < 60 && !text.includes("(X10 (nested))")) {
			const summaryOf = async source => {
				const doc = makeDocument(source, { uri: `macro-path-${index}.nc` });
				await machine.setMachineMode(doc, mode);
				await machine.setGCodeDialect(doc, "fanucIso");
				const trace = buildExecutionTrace(doc, { includeExecutionEntries: true, includeDecompositionData: true, maxExecutionSteps: 500 });
				const pathPoints = motion.analyzeVisionRange(doc, undefined, { ...getVisionOptions(doc), executionTrace: trace }).rows
					.filter(row => row.type === "motion" && row.points && row.points.length)
					.map(row => {
						const point = row.points[row.points.length - 1];
						return [point.x, point.y, point.z].map(value => Math.round(value * 1e5) / 1e5).join(",");
					});
				const macros = {};
				for (const entry of trace.executionEntries || []) {
					for (const item of entry.assignments || []) {
						const key = item.resolvedMacro || item.macro;
						if (key) macros[key] = Number.isFinite(item.resolvedValue) ? Math.round(item.resolvedValue * 1e5) / 1e5 : item.resolvedValue;
					}
				}
				return { pathPoints, stopReason: trace.stopReason, macros };
			};
			assert.deepEqual(await summaryOf(once), await summaryOf(text), `macro program ${index}: keeps toolpath, stop reason and macro values`);
		}
	}
});

test("Reconstructor and Alert handle nested Macro B brackets, skips, comments, corners, and scientific notation", async () => {
	const options = getFormattingOptions(makeDocument(""), { decimalPlaces: 3, addMissingDecimal: true });

	// Nested WHILE condition indentation + N-numbered / block-skipped END dedenting.
	assert.equal(
		formatDocumentText("WHILE[[#180 LT 10] AND [#181 GT 0]] DO1\n#180=#180+1\nN200 END1\nG01 X1", options),
		"WHILE[[#180 LT 10.000] AND [#181 GT 0.000]] DO1\n    #180 = #180 + 1.000\nN200 END1\nG01 X1.000"
	);
	assert.equal(
		formatDocumentText("/1 WHILE[ABS[#180] LT 5] DO1\n/1 #180=#180+1\n/1 END1\nG01 X1", options),
		"/1 WHILE[ABS[#180] LT 5.000] DO1\n    /1 #180 = #180 + 1.000\n/1 END1\nG01 X1.000"
	);
	assert.equal(formatDocumentText("N5 DO1\nG01 X1\nEND1", options), "N5 DO1\n    G01 X1.000\nEND1", "a loop without WHILE");

	// Nested address brackets format every literal, not just up to the first ].
	assert.equal(
		formatDocumentText("G01 X[[1+2]*[3+4]] Y[SIN[30]+COS[60]] Z[1+[2*3]+4]", options),
		"G01 X[[1.000 + 2.000] * [3.000 + 4.000]] Y[SIN[30.000] + COS[60.000]] Z[1.000 + [2.000 * 3.000] + 4.000]"
	);

	// Alert flags all missing decimals across nested address brackets, not only before the first ].
	const alertDoc = makeDocument("G01 X[SIN[30]+COS[60]] Y[1+[2*3]+4] F100.", { uri: "nested-decimals.nc" });
	const flagged = [];
	updateDiagnostics(alertDoc, { set: (_, items) => flagged.push(...items), delete() {} });
	const missingTokens = flagged
		.filter(item => /missing a decimal point/.test(item.message))
		.map(item => alertDoc.lineAt(item.range.start.line).text.slice(item.range.start.character, item.range.end.character));
	assert.deepEqual(missingTokens, ["30", "60", "1", "2", "3", "4"]);

	// Scientific notation survives formatting and keeps execution/toolpath intact.
	const sci = "#180=1.5e-2\n#181=1e+3\nG90 G0 X0 Y0\nG1 X#180 Y1.5e-2 F100\nM30";
	const sciFormatted = formatDocumentText(sci, options);
	assert.equal(sciFormatted, "#180 = 1.5E-2\n#181 = 1E+3\nG90 G00 X0.000 Y0.000\nG01 X#180 Y1.5E-2 F100.000\nM30");
	assert.deepEqual(await toolpath(sciFormatted, "mill"), await toolpath(sci, "mill"));

	// Corner rounding/chamfer and mid-line comment spacing stay valid.
	assert.equal(formatDocumentText("G1 X10,R2 F100", options), "G01 X10.000 ,R2.000 F100.000");
	assert.equal(formatDocumentText("G1 X10 ,R2 F100", options), "G01 X10.000 ,R2.000 F100.000");
	assert.equal(formatDocumentText("G1 X#180,C2 F100", options), "G01 X#180 ,C2.000 F100.000");
	assert.equal(formatDocumentText("G1 (mid) X10 F100", options), "G01 (mid) X10.000 F100.000");
});

test("macro expression and condition parsers reject pathological nesting without stack overflow or quadratic hang", () => {
	const started = Date.now();
	for (const expr of [
		"[".repeat(2000) + "1" + "]".repeat(2000),
		"SIN[".repeat(2000) + "30" + "]".repeat(2000),
		"-".repeat(15000) + "1"
	]) {
		const result = explainNumericExpression(expr, new Map());
		assert.equal(typeof result.value, "number");
	}
	assert.equal(explainNumericExpression("-".repeat(15000) + "1", new Map()).value, 1);

	const deepBrackets = "[".repeat(2000) + "#180 EQ 1" + "]".repeat(2000);
	const t1 = buildExecutionTrace(makeDocument(`#180=1\nIF${deepBrackets} THEN #181=9\nM30`));
	assert.equal(t1.stopReason, "complete");

	const deepOr = "[[".repeat(2000) + "#180 EQ 1" + "] OR [#180 EQ 1]]".repeat(2000);
	const t2 = buildExecutionTrace(makeDocument(`#180=1\nIF${deepOr} THEN #181=9\nM30`));
	assert.ok(t2.problems.some(item => /nested too deeply/.test(item.message)));

	assert.ok(Date.now() - started < 2000, "pathological nesting finishes well under 2 seconds");
});
