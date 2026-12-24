const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { buildConditionalStructures, buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { decomposeDocument } = require("../src/kaijuDecomposition");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");

test("issue 3: slash-prefixed IF and ENDIF match without false Alert diagnostics", () => {
	const document = makeDocument("/IF[#175 EQ #176] THEN\n/    X[#174 + 5.]\n/ENDIF");
	assert.deepEqual(buildConditionalStructures(document).problems, []);
	let warnings;
	updateDiagnostics(document, { set(uri, value) { warnings = value; }, delete() {} });
	assert.equal(warnings.some(item => /matching.*(?:IF|ENDIF)/.test(item.message)), false);
});

test("plain, slash and numbered prefixes match nested blocks and retain source lines", () => {
	for (const prefix of ["", "/", "/1", "/9", " /2 N100 ", "N100 /3 "]) {
		const document = makeDocument([
			"IF [1 EQ 1] THEN",
			`${prefix}IF [1 EQ 2] THEN`,
			`${prefix}#100 = 10.`,
			`${prefix}ELSE`,
			`${prefix}#100 = 20.`,
			`${prefix}ENDIF`,
			"ELSE", "#100 = 30.", "ENDIF"
		].join("\n"));
		const structures = buildConditionalStructures(document);
		assert.deepEqual(structures.problems, [], prefix);
		assert.deepEqual(structures.blocks.get(1), { startLine: 1, elseLine: 3, endLine: 5 });
		assert.deepEqual(structures.blocks.get(0), { startLine: 0, elseLine: 6, endLine: 8 });
	}
});

test("prefixed conditional execution selects the correct branch including inline ELSE bodies", async () => {
	for (const prefix of ["/", "/1", "/9", "/2 N100 "]) {
		for (const condition of [0, 1]) {
			const document = makeDocument([
				`${prefix}IF [${condition} EQ 1] THEN`,
				"#100=10.",
				`${prefix}ELSE #100=20.`,
				`${prefix}ENDIF`,
				"G1 X#100", "M30"
			].join("\n"));
			const trace = buildExecutionTrace(document, { includeExecutionEntries: true });
			assert.equal(trace.status, "ready", prefix);
			assert.deepEqual(trace.problems, []);
			assert.equal(trace.executionEntries.find(item => item.lineNumber === 4).macroValues["#100"], condition ? 10 : 20);
			const result = await decomposeDocument(document, { promptForUnknownMacros: false });
			assert.match(result.text, new RegExp(`G01 X${condition ? 10 : 20}`));
		}
	}
});

test("prefixed unmatched and duplicate delimiters still report their actual source lines", () => {
	const structures = buildConditionalStructures(makeDocument("/ELSE\n/ENDIF\n/1IF [1 EQ 1] THEN\n/1ELSE\n/1ELSE\n/1ENDIF\n/9IF [1 EQ 1] THEN"));
	assert.deepEqual(structures.problems.map(item => [item.lineNumber, item.message]), [
		[0, "ELSE has no matching IF THEN before it."],
		[1, "ENDIF has no matching IF THEN before it."],
		[4, "IF THEN block already has an ELSE."],
		[6, "IF THEN has no matching ENDIF."]
	]);
});

test("protected markers and division expressions do not close a conditional", () => {
	const document = makeDocument("/IF [1 EQ 1] THEN\n(/ENDIF)\n</ELSE>\n#100 = 8. / 2.\n/ENDIF");
	const structures = buildConditionalStructures(document);
	assert.deepEqual(structures.problems, []);
	assert.deepEqual(structures.blocks.get(0), { startLine: 0, elseLine: undefined, endLine: 4 });
	const trace = buildExecutionTrace(document, { includeExecutionEntries: true });
	assert.equal(trace.executionEntries.find(item => item.lineNumber === 3).macroValues["#100"], 4);
});

test("a ';' that ends the block doesn't make IF THEN or ELSE an inline branch", () => {
	const plain = "#100=2\nIF [#100 EQ 1] THEN\nG0 X500.\nELSE\nG0 X400.\nENDIF\nM30";
	const formatted = formatDocumentText(plain, getFormattingOptions(makeDocument(plain), { enabled: true, autoSemicolon: true, addPercentDelimiters: false }));
	assert.match(formatted, /THEN;/);
	for (const source of [formatted, plain.replace("THEN", "THEN ; (NEXT)"), plain.replace("THEN", "THEN (NEXT);")]) {
		const runLines = text => buildExecutionTrace(makeDocument(text), { includeExecutionEntries: true }).executionEntries.map(entry => entry.lineNumber);
		assert.deepEqual(runLines(source), [0, 1, 3, 4, 5, 6], source);
		assert.deepEqual(runLines(source.replace("EQ 1", "EQ 2")), [0, 1, 2, 3, 6], source);
		let warnings;
		updateDiagnostics(makeDocument(source), { set(uri, value) { warnings = value; }, delete() {} });
		assert.deepEqual(warnings.filter(item => /matching/.test(item.message)), [], source);
	}
	const inline = buildExecutionTrace(makeDocument("#1=1\nIF[#1 EQ 1]THEN X1.;\nIF[#1 EQ 2]THEN X2. ELSE;\nM30"), { includeExecutionEntries: true });
	assert.deepEqual(inline.executionEntries.map(entry => entry.effectiveCodeLine), ["#1=1", "X1.;", "", "M30"]);
});
