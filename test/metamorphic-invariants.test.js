// Metamorphic and dialect-matrix tests: semantics-preserving rewrites
// (Decomposition, Alias, formatting, casing, CRLF, comments, packed words)
// must keep the same toolpath, cycle time and macro state, and every machine
// setting combination must behave consistently across consumers.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument, configurationValues } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { buildAliasEntries } = require("../src/MetaMacroEngine");
const { G_CODE_OPERATIONS } = require("../src/MetaGCodeDialect");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { toggleAliases } = require("../src/kaijuAlias");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const stored = new Map();
machine.initializeMachineMode({
	workspaceState: {
		get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
		update: async (key, value) => stored.set(key, value)
	}
});

const examples = fs.readdirSync(path.join(__dirname, "..", "examples"))
	.filter(name => name.endsWith(".nc"))
	.map(name => ({
		name,
		text: fs.readFileSync(path.join(__dirname, "..", "examples", name), "utf8"),
		mode: /^0[125]/.test(name) ? "latheDiameter" : "mill"
	}));

let uriCounter = 0;

async function evaluateProgram(text, mode, { dialectId = "fanucIso", maxExecutionSteps = 5000 } = {}) {
	const document = makeDocument(text, { uri: `meta-inv-${uriCounter++}.nc` });
	await machine.setMachineMode(document, mode);
	await machine.setGCodeDialect(document, dialectId);
	const visionOptions = getVisionOptions(document);
	const chronoOptions = getChronobladeOptions(document);
	const trace = buildExecutionTrace(document, {
		includeExecutionEntries: true,
		includeDecompositionData: true,
		maxExecutionSteps
	});
	const pathPoints = motion.analyzeVisionRange(document, undefined, { ...visionOptions, executionTrace: trace }).rows
		.filter(row => row.type === "motion" && row.points && row.points.length)
		.map(row => {
			const point = row.points[row.points.length - 1];
			return [point.x, point.y, point.z].map(value => Math.round(value * 1e4) / 1e4).join(",");
		});
	const chrono = motion.analyzeChronobladeRange(document, undefined, { ...chronoOptions, executionTrace: trace });
	const totalTime = Math.round((chrono.summary?.totalTimeSeconds || 0) * 1e3) / 1e3;
	const finalMacros = {};
	for (const [macro, history] of trace.lineMacroHistories?.entries() || []) {
		void macro;
		void history;
	}
	const lastValues = new Map();
	for (const entry of trace.executionEntries || []) {
		for (const assignment of entry.assignments || []) {
			const key = assignment.resolvedMacro || assignment.macro;
			const resolved = assignment.resolvedValue;
			if (key && !key.startsWith("@")) {
				lastValues.set(key, Number.isFinite(resolved) ? Math.round(resolved * 1e5) / 1e5 : resolved);
			}
		}
	}
	for (const [key, value] of [...lastValues.entries()].sort()) {
		finalMacros[key] = value;
	}
	return { document, trace, pathPoints, totalTime, finalMacros };
}

test("Decomposition round-trip keeps the exact toolpath and cycle time on examples and macro programs", async () => {
	const programs = [
		...examples,
		{
			name: "while+arcs+corners",
			mode: "mill",
			text: "G90 G17 G94\n#100=0.\nG0 X0. Y0. Z5.\nWHILE[#100 LT 3.] DO1\n#100=#100+1.\nG1 Z-[#100*2.] F200.\nG1 X20. ,R3. F400.\nG1 Y20.\nG2 X0. Y0. R20.\nEND1\nM30"
		},
		{
			name: "G65+G10+G55",
			mode: "mill",
			text: "G90 G17 G94 G54\nG10 L2 P2 X50. Y25. Z0.\nG55\nG0 X0. Y0. Z10.\nG65 P9001 A10. B20. F300.\nM30\nO9001\nG1 X#1 Y#2 F#9\nM99"
		},
		{
			name: "lathe+CSS+G31",
			mode: "latheDiameter",
			text: "G18 G21 G99\nG50 S2000\nG96 S150 M03\nG0 X60. Z5.\nG31 Z-10. F0.2 (TOUCH [@-4.5])\nG1 X40. Z[#5062-5.] F0.2\nM30"
		},
		{
			name: "nested-IF+indirect",
			mode: "mill",
			text: "G90 G17 G94\n#180=185\n#[#180]=15.\nG0 X0. Y0. Z0.\nIF[[#185 GT 10.] AND [#180 EQ 185]] THEN #186=#185*2.\nG1 X#186 Y#185 F300.\nM30"
		}
	];

	for (const program of programs) {
		const original = await evaluateProgram(program.text, program.mode);
		const decomposed = await decomposeDocument(original.document, { promptForUnknownMacros: false });
		assert.ok(decomposed && decomposed.text, `${program.name}: produced decomposed output`);
		const reevaluated = await evaluateProgram(decomposed.text, program.mode);
		assert.deepEqual(reevaluated.pathPoints, original.pathPoints, `${program.name}: Decomposition preserves Vision toolpath`);
		assert.ok(
			Math.abs(reevaluated.totalTime - original.totalTime) < 0.05,
			`${program.name}: Decomposition preserves Chronoblade time (${original.totalTime}s vs ${reevaluated.totalTime}s)`
		);
	}
});

test("casing, CRLF, comments, and packed words preserve toolpath, cycle time and macro state", async () => {
	const stripCodeSpaces = text => text.split(/\r?\n/).map(line => {
		if (/\b(?:WHILE|IF|THEN|ELSE|ENDIF|GOTO|AND|OR|XOR|MOD|EQ|NE|GT|GE|LT|LE|DO|END)\b/i.test(line)) return line;
		let output = "";
		let inComment = false;
		let inAngle = false;
		for (const char of line) {
			if (char === "(" && !inAngle) inComment = true;
			else if (char === ")" && inComment) inComment = false;
			else if (char === "<" && !inComment) inAngle = true;
			else if (char === ">" && inAngle) inAngle = false;
			if ((char === " " || char === "\t") && !inComment && !inAngle) continue;
			output += char;
		}
		return output;
	}).join("\n");

	for (const example of examples) {
		const baseline = await evaluateProgram(example.text, example.mode);
		const variants = [
			["lowercase", example.text.toLowerCase()],
			["crlf", example.text.replace(/\r?\n/g, "\r\n")],
			["packed", stripCodeSpaces(example.text)],
			["commented", example.text.split(/\r?\n/).map(line => line.trim() && line.trim() !== "%" ? `${line} (NOTE)` : line).join("\n")]
		];
		for (const [label, variantText] of variants) {
			const variant = await evaluateProgram(variantText, example.mode);
			assert.deepEqual(variant.pathPoints, baseline.pathPoints, `${example.name} [${label}]: toolpath`);
			assert.ok(
				Math.abs(variant.totalTime - baseline.totalTime) < 0.05,
				`${example.name} [${label}]: time (${baseline.totalTime}s vs ${variant.totalTime}s)`
			);
			assert.deepEqual(variant.finalMacros, baseline.finalMacros, `${example.name} [${label}]: macro values`);
		}
	}

	const packedKeywordPairs = [
		["IF+GOTO", "#100=1.\nG90 G0 X0. Y0.\nIF [#100 EQ 1.] GOTO 10\nG1 X99. F100.\nN10 G1 X25. F100.\nM30",
			"#100=1.\nG90G0X0.Y0.\nIF[#100EQ1.]GOTO10\nG1X99.F100.\nN10G1X25.F100.\nM30"],
		["WHILE+DO+END", "#100=0.\nG90 G0 X0. Y0.\nWHILE [#100 LT 3.] DO1\n#100=#100+1.\nG1 X[#100*10.] F200.\nEND1\nM30",
			"#100=0.\nG90G0X0.Y0.\nWHILE[#100LT3.]DO1\n#100=#100+1.\nG1X[#100*10.]F200.\nEND1\nM30"],
		["IF+THEN", "#100=5.\nG90 G0 X0. Y0.\nIF [#100 GE 5.] THEN #101=12.\nG1 X#101 F100.\nM30",
			"#100=5.\nG90G0X0.Y0.\nIF[#100GE5.]THEN#101=12.\nG1X#101F100.\nM30"],
		["G65", "G90 G0 X0. Y0.\nG65 P9001 A10. B5. F200.\nM30\nO9001\nG1 X#1 Y#2 F#9\nM99",
			"G90G0X0.Y0.\nG65P9001A10.B5.F200.\nM30\nO9001\nG1X#1Y#2F#9\nM99"],
		["G10", "G90 G54 G0 X0. Y0.\nG10 L2 P1 X10. Y20.\nG1 X5. F100.\nM30",
			"G90G54G0X0.Y0.\nG10L2P1X10.Y20.\nG1X5.F100.\nM30"],
		["M98", "G90 G0 X0. Y0.\nM98 P1000 L2\nM30\nO1000\nG91 G1 X5. F100.\nM99",
			"G90G0X0.Y0.\nM98P1000L2\nM30\nO1000\nG91G1X5.F100.\nM99"],
		["G31 touch", "G90 G0 X0. Z5.\nG31 Z-10. F100. (TOUCH [@-3.2])\nG1 X10. Z#5063 F100.\nM30",
			"G90G0X0.Z5.\nG31Z-10.F100.(TOUCH[@-3.2])\nG1X10.Z#5063F100.\nM30"]
	];
	for (const [name, spaced, packed] of packedKeywordPairs) {
		const a = await evaluateProgram(spaced, "mill");
		const b = await evaluateProgram(packed, "mill");
		assert.deepEqual(b.pathPoints, a.pathPoints, `${name}: packed toolpath`);
		assert.ok(Math.abs(b.totalTime - a.totalTime) < 0.05, `${name}: packed cycle time`);
		assert.deepEqual(b.finalMacros, a.finalMacros, `${name}: packed macro values`);
	}
});

test("Alias toggle round-trips exact text and keeps toolpath and timing while aliased", async () => {
	const host = installFakeHost();
	const cases = [
		["standard", "(#100 Stock diameter)\n(#101 Depth)\nG90 G17 G94\n#100=50.\n#101=10.\nG0 X0. Y0. Z5.\nG1 X#100 Z-#101 F200.\nM30"],
		["indirect+expr", "(#180 Base)\n(#181 Step)\nG90 G17 G94\n#180=10.\n#181=2.\nG0 X0. Y0.\nG1 X[#180+#181*2.] Y[#180+1.] F150.\nM30"],
		["loop", "(#180 Count)\nG90 G17 G94\n#180=0.\nG0 X0. Y0.\nWHILE[#180 LT 3.] DO1\n#180=#180+1.\nG1 X[#180*5.] F100.\nEND1\nM30"]
	];

	for (const [name, source] of cases) {
		const baseline = await evaluateProgram(source, "mill");
		const doc1 = host.makeTextDocument(source, `alias-inv-${name}.nc`);
		const editor1 = host.editorFor(doc1, 0);
		const entries = buildAliasEntries(doc1).filter(entry => entry.alias);
		assert.ok(entries.length > 0, `${name}: has aliases`);
		await toggleAliases(editor1, entries);
		const aliasedText = editor1.edits[0].newText;
		assert.notEqual(aliasedText, source, `${name}: aliases applied`);

		const aliasedEval = await evaluateProgram(aliasedText, "mill");
		assert.deepEqual(aliasedEval.pathPoints, baseline.pathPoints, `${name}: aliased toolpath matches`);
		assert.ok(Math.abs(aliasedEval.totalTime - baseline.totalTime) < 0.05, `${name}: aliased cycle time matches`);

		const doc2 = host.makeTextDocument(aliasedText, `alias-inv-${name}.nc`);
		const editor2 = host.editorFor(doc2, 0);
		await toggleAliases(editor2, entries);
		assert.equal(editor2.edits[0].newText, source, `${name}: disabling aliases restores exact text`);
	}
});

test("Reconstructor preserves semicolon comments in comment mode, spaces POW, and keeps macro values", async () => {
	const commentProgram = [
		"; Header comment #180",
		"G90 G0 X0 Y0 ; move to X50 (pass 1)",
		"#180=2*POW[2,3] ; set #181 at x5",
		"; WHILE [1 EQ 1] DO1",
		"G1 X#180 F100 ; cut",
		"M30"
	].join("\n");

	const formatted = formatDocumentText(
		commentProgram,
		getFormattingOptions(makeDocument(commentProgram), {
			decimalPlaces: 3,
			addMissingDecimal: true,
			semicolonMode: "comment",
			autoSemicolon: true
		})
	);
	assert.deepEqual(formatted.split("\n"), [
		"; Header comment #180",
		"G90 G00 X0.000 Y0.000 ; move to X50 (pass 1)",
		"#180 = 2.000 * POW[2.000,3.000] ; set #181 at x5",
		"; WHILE [1 EQ 1] DO1",
		"G01 X#180 F100.000 ; cut",
		"M30"
	]);
	assert.equal(
		formatDocumentText(formatted, getFormattingOptions(makeDocument(formatted), { semicolonMode: "comment", autoSemicolon: true })),
		formatted,
		"comment-mode formatting is idempotent"
	);
});

test("machine-setting and custom-dialect matrix runs consistently across consumers without crashes", async () => {
	const customBindings = {
		mill: { [G_CODE_OPERATIONS.MOTION_LINEAR]: { letter: "G", code: 111 } }
	};

	const program = [
		"G90 G17 G21 G94",
		"#180 = ASIN[-0.5]",
		"#181 = #0",
		"/1 #182 = 5",
		"G0 X0 Y0 Z0 ; ignored X99 on comment machines",
		"G1 X10 Y[#180 / 30] F100",
		"IF [#181 EQ 0] THEN #183 = 1",
		"M30"
	].join("\n");

	const reboundProgram = program.replace("G1 X10", "G111 X10");
	const matrix = [
		{ semicolonMode: "endOfBlock", emptyMacros: "empty", signedAngles: false, blockDelete: false, bindings: undefined },
		{ semicolonMode: "comment", emptyMacros: "empty", signedAngles: false, blockDelete: false, bindings: undefined },
		{ semicolonMode: "comment", emptyMacros: "zero", signedAngles: true, blockDelete: true, bindings: undefined },
		{ semicolonMode: "endOfBlock", emptyMacros: "zero", signedAngles: true, blockDelete: false, bindings: customBindings }
	];

	try {
		for (let index = 0; index < matrix.length; index++) {
			const cfg = matrix[index];
			const profileId = `matrix-profile-${index}`;
			configurationValues.set("kaijuNC.machineProfiles.customProfiles", [{
				...machine.GENERIC_MACHINE_PROFILE,
				id: profileId,
				label: `Matrix ${index}`,
				machineMode: "mill",
				gCodeDialectId: "fanucIso",
				semicolonMode: cfg.semicolonMode,
				emptyMacros: cfg.emptyMacros,
				signedAngles: cfg.signedAngles,
				...(cfg.bindings ? { bindings: cfg.bindings } : {})
			}]);
			configurationValues.set("kaijuNC.machineProfiles.defaultProfile", profileId);
			configurationValues.set("kaijuNC.machineProfiles.blockDelete", cfg.blockDelete);

			const source = cfg.bindings ? reboundProgram : program;
			const doc = makeDocument(source, { uri: `matrix-${index}.nc` });
			const trace = buildExecutionTrace(doc, { includeExecutionEntries: true, includeDecompositionData: true });
			const vOpts = getVisionOptions(doc);
			const vision = motion.analyzeVisionRange(doc, undefined, { ...vOpts, executionTrace: trace });
			const chrono = motion.analyzeChronobladeRange(doc, undefined, { ...getChronobladeOptions(doc), executionTrace: trace });
			updateDiagnostics(doc, { set() {}, delete() {} });

			// Formatter must be idempotent and respect machine semicolonMode.
			const fmtOpts = getFormattingOptions(doc);
			const once = formatDocumentText(source, fmtOpts);
			assert.equal(formatDocumentText(once, fmtOpts), once, `matrix ${index}: formatter idempotent`);
			if (cfg.semicolonMode === "comment") {
				assert.match(once, /; ignored X99 on comment machines/, `matrix ${index}: semicolon comment untouched`);
			}

			// Check signedAngles, emptyMacros, blockDelete and semicolonMode semantics agree in Vision & Trace.
			const moveRow = vision.rows.find(row => row.type === "motion" && row.lineNumber === 6);
			assert.ok(moveRow, `matrix ${index}: linear move drawn`);
			assert.ok(Math.abs(moveRow.end.y - (cfg.signedAngles ? -1 : 11)) < 1e-4, `matrix ${index}: signedAngles reflected in Vision Y`);
			assert.ok(chrono.summary.totalTimeSeconds > 0, `matrix ${index}: Chronoblade timed the move`);

			const rapidRow = vision.rows.find(row => row.type === "motion" && row.lineNumber === 5);
			assert.equal(rapidRow.end.x, cfg.semicolonMode === "comment" ? 0 : 99, `matrix ${index}: semicolonMode on line 5`);

			const assignments = new Map();
			for (const entry of trace.executionEntries) {
				for (const item of entry.assignments || []) assignments.set(item.macro, item.resolvedValue);
			}
			assert.equal(assignments.has("#182"), !cfg.blockDelete, `matrix ${index}: blockDelete respected`);
			assert.equal(assignments.get("#183"), cfg.emptyMacros === "zero" ? 1 : undefined, `matrix ${index}: emptyMacros respected`);
		}
	} finally {
		configurationValues.clear();
	}
});
