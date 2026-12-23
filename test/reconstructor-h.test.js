const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");

test("Reconstructor formats incremental C H but preserves same-block tool-length H", () => {
	const options = getFormattingOptions(makeDocument(""));
	const source = [
		"G01 H90 W-1",
		"G43 H01 Z4",
		"G44 H[#100+1] Z5",
		"G01 H[#100+1] W-2",
		"G43 H02 (offset H99)",
		"G01 H-45.5",
		"G01 H#100",
		"G43 H#100",
		"T0303 H90",
		"#H100 = 1 (named macro)"
	].join("\n");
	const formatted = formatDocumentText(source, options);

	assert.deepEqual(formatted.split("\n"), [
		"G01 H90.000 W-1.000",
		"G43 H01 Z4.000",
		"G44 H[#100 + 1] Z5.000",
		"G01 H[#100 + 1.000] W-2.000",
		"G43 H02 (offset H99)",
		"G01 H-45.500",
		"G01 H#100",
		"G43 H#100",
		"T0303 H90.000",
		"#H100 = 1.000 (named macro)"
	]);
	assert.equal(formatDocumentText(formatted, options), formatted);
});

test("Reconstructor preserves same-block H on 5-axis G43.4 and G43.5 tool-length codes", () => {
	const options = getFormattingOptions(makeDocument(""));
	const source = [
		"G43.4 H01 Z10",
		"G43.5 H[#100+1] Z10",
		"G43.1 H02 Z5"
	].join("\n");
	const formatted = formatDocumentText(source, options);

	assert.deepEqual(formatted.split("\n"), [
		"G43.4 H01 Z10.000",
		"G43.5 H[#100 + 1] Z10.000",
		"G43.1 H02 Z5.000"
	]);
	assert.equal(formatDocumentText(formatted, options), formatted);
});

test("Reconstructor honors disabled missing decimals for motion H", () => {
	const options = getFormattingOptions(makeDocument(""), { addMissingDecimal: false });
	assert.equal(formatDocumentText("G01 H90\nG01 H.5\nG43 H01", options),
		"G01 H90\nG01 H0.500\nG43 H01");
});

// Each source line, what it formats to, and that formatting it again changes nothing.
function assertFormatted(cases, overrides) {
	const options = getFormattingOptions(makeDocument(""), { machineMode: "mill", gCodeDialectId: "fanucIso", ...overrides });
	for (const [source, expected] of cases) {
		assert.equal(formatDocumentText(source, options), expected, source);
		assert.equal(formatDocumentText(expected, options), expected, `${source}: twice`);
	}
}

test("Reconstructor keeps the N number of an M98 call whole", () => {
	assertFormatted([
		["M98 H21", "M98 H21"],
		["M98P1000H21L3", "M98 P1000 H21 L3"],
		["M98 H[#1+20]", "M98 H[#1 + 20]"],
		["M98 H 21 #1=5", "M98 H 21 #1 = 5.000"],
		["G65 P1000 H21 (M98)", "G65 P1000 H21.000 (M98)"]
	]);
	// An incremental C move, so a lathe: on a mill H names an offset.
	assertFormatted([["G01 H90 ; M98", "G01 H90.000 ; M98"]], { semicolonMode: "comment", machineMode: "latheDiameter" });
});

test("Reconstructor leaves a comment with an extra ( closed where it was", () => {
	assertFormatted([
		["T1 M6 (DRILL (1/2)", "T01 M06 (DRILL (1/2)"],
		["G0 X5. (CLAMP AT X50. Z-3. (OP10) M8", "G00 X5.000 (CLAMP AT X50. Z-3. (OP10) M08"],
		["(A (B) G0 X5. (C)", "(A (B) G00 X5.000 (C)"],
		["G0 X5 (A (B) C) M8", "G00 X5.000 (A [B] C) M08"]
	]);
});

test("Reconstructor leaves DPRNT and BPRNT text as written", () => {
	assertFormatted([
		["DPRNT[X#100[53]Y#101[53]]", "DPRNT[X#100[53]Y#101[53]]"],
		["BPRNT[C**X#100[3]M#10[0]]", "BPRNT[C**X#100[3]M#10[0]]"],
		["n100 dprnt[**PART1*X5*#depth[24]] (X5)", "N100 DPRNT[**PART1*X5*#depth[24]] (X5)"],
		["/2 IF[#1 EQ 5] THEN DPRNT[A  B#1[20]];", "/2 IF[#1 EQ 5.000] THEN DPRNT[A  B#1[20]];"]
	]);
});

test("Reconstructor doesn't divide by the number of a block skip", () => {
	assertFormatted([
		["N10 /2 #100=5", "N10 /2 #100 = 5.000"],
		["N20/3G1X#100F100.", "N20/3 G01 X#100 F100.000"],
		["N30 / 2 IF[#1 EQ 1] GOTO 30", "N30 /2 IF[#1 EQ 1.000] GOTO 30"],
		["(NOTE) /2 #1=5", "(NOTE) /2 #1 = 5.000"],
		["N40 #1=4/2", "N40 #1 = 4.000 / 2.000"],
		["WHILE[#1LT5]DO1\nN20 /2 END1\nG1 X1.", "WHILE[#1LT5]DO1\nN20 /2 END1\nG01 X1.000"]
	]);
});

test("Reconstructor keeps whole-number words whole when they are typed with a space", () => {
	assertFormatted([
		["G65 P 9010 A#1", "G65 P 9010 A#1"],
		["N 10 G 1 X 5 Y#1", "N 10 G 1 X 5.000 Y#1"],
		["G43 H 1 Z#5", "G43 H 1 Z#5"],
		["T 5 M 6 #1=2", "T 5 M 6 #1 = 2.000"],
		["G83 X#1 Z-5. R2. K 2", "G83 X#1 Z-5.000 R2.000 K 2"],
		["#1=#2 MOD 5", "#1 = #2 MOD 5.000"]
	]);
});

test("Reconstructor separates packed words before a signed macro, D and N", () => {
	assertFormatted([
		["G1X5Z-#100F100", "G01 X5.000 Z-#100 F100.000"],
		["G1X5Z-[#100+1]", "G01 X5.000 Z-[#100 + 1.000]"],
		["G1X5Z-[1+2]", "G01 X5.000 Z-[1.000 + 2.000]"],
		["G41X5D1", "G41 X5.000 D1"],
		["O1000N10G1X1.5E-2", "O1000 N10 G01 X1.5E-2"],
		["#1=ROUND[#2]AND[#3]", "#1 = ROUND[#2]AND[#3]"]
	]);
});

test("Reconstructor lines up END with a WHILE at the left margin", () => {
	for (const leadingWhitespace of ["preserveTabs", "preserve"]) {
		assertFormatted([[
			"WHILE[#1LT5]DO1\n\tWHILE[#2LT5]DO2\n\t\t#2=#2+1\n\t\tEND2\n\tEND1\nG1 X1.",
			"WHILE[#1LT5]DO1\n\tWHILE[#2LT5]DO2\n\t\t#2 = #2 + 1.000\n\tEND2\nEND1\nG01 X1.000"
		]], { leadingWhitespace });
	}
});
