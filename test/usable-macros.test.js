const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { parseMacroRanges, formatMacroRanges, isMacroInRanges } = require("../src/MetaMacroEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const CURRENT = "kaijuNC.machineProfiles.defaultProfile";
const ENABLED = "kaijuNC.alerts.usableMacros.enabled";
const LIST = "1-33, 100-199, 500-999, 1001-";

const profile = changes => {
	const { id, ...base } = machine.GENERIC_MACHINE_PROFILE;
	return { ...base, id: "shop", label: "Lathe 3", machineMode: "latheDiameter", usableMacros: LIST, ...changes };
};

function use(changes = {}) {
	configurationValues.set(MACHINES, [profile(changes)]);
	configurationValues.set(CURRENT, "shop");
}

function warningsFor(source) {
	let warnings = [];
	updateDiagnostics(makeDocument(source), { set(uri, value) { warnings = value; }, delete() {} });
	return warnings.filter(warning => warning.code === "unlistedMacro");
}

const found = source => warningsFor(source).map(warning => `${warning.range.start.line}:${warning.message.split(" ")[0]}`);

test.afterEach(() => { for (const key of [MACHINES, CURRENT, ENABLED]) configurationValues.delete(key); });

test("a macro outside the machine's list is one caution at its first use", () => {
	use();
	const [warning, ...rest] = warningsFor("#100=1.\nG1 X#250 F0.2\n#250=#100\nX#250\nM30");
	assert.equal(rest.length, 0);
	assert.equal(warning.severity, vscode.DiagnosticSeverity.Warning);
	assert.deepEqual([warning.range.start.line, warning.range.start.character, warning.range.end.character], [1, 4, 8]);
	assert.equal(warning.message, `#250 isn't in the usable macros of Lathe 3: ${LIST}. It is used on 2 other lines. Change the list on the machine page's Machine tab.`);
});

test("both ends of each range are in the list, and system variables need listing too", () => {
	use();
	assert.deepEqual(found("#1=1\n#33=1\n#34=1\n#99=1\n#100=1\n#199=1\n#200=1\n#499=1\n#500=1\n#999=1\n#1000=1\n#1001=1\n#5=#5221\nM30"),
		["2:#34", "3:#99", "6:#200", "7:#499", "10:#1000"]);
	use({ usableMacros: "100-199" });
	assert.deepEqual(found("#100=#5221\nM30"), ["0:#5221"]);
});

test("#0, comments and angle brackets aren't uses, and names count as their number", () => {
	use();
	assert.deepEqual(found("(#250 [@3.0])\n<#260 NOTE>\n#100=#0\nM30"), []);
	assert.match(warningsFor("#240 = 0.2 (FINISH ALLOWANCE)\nG1 X#finish_allowance F0.2\nM30")[0].message, /^#240 \(/);
	assert.equal(warningsFor("#240 = 0.2 (FINISH ALLOWANCE)\nG1 X#finish_allowance F0.2\nM30").length, 1);
});

test("text after ; counts only where ; ends a block", () => {
	use();
	assert.deepEqual(found("#100=1 ; #250=2\nM30"), ["0:#250"]);
	use({ semicolonMode: "comment" });
	assert.deepEqual(found("#100=1 ; #250=2\nM30"), []);
});

test("an indirect macro is checked once Trace knows which one it is", () => {
	use();
	const [warning, ...rest] = warningsFor("#1=198\nWHILE[#1LT203]DO1\n#[#1]=0\n#1=#1+1\nEND1\nG0 X1. Z[#1]\nM30");
	assert.equal(warning.message.split(" ")[0], "#200");
	assert.deepEqual([warning.range.start.line, warning.range.start.character, warning.range.end.character], [2, 0, 5]);
	assert.deepEqual(rest.map(item => item.message.split(" ")[0]), ["#201", "#202"]);
	assert.deepEqual(found("#1=150\n#[#1+100]=0\nM30"), ["1:#250"]);
	assert.deepEqual(found("#1=250\n#[#1]=0\n#250=1\nM30"), ["2:#250"], "a macro the program names is reported there");
	assert.deepEqual(found("#[#1+250]=0\nM30"), [], "an address from a macro the program doesn't set isn't known");
});

test("with two indirect macros on a line, the caution is on the one it names", () => {
	use();
	const marked = source => warningsFor(source).map(({ range }) => source.split("\n")[range.start.line].slice(range.start.character, range.end.character));
	assert.deepEqual(marked("#[100]=#[250]\nM30"), ["#[250]"]);
	assert.deepEqual(marked("#1=250\n#[100]=#[#1]\nM30"), ["#[#1]"]);
	assert.deepEqual(marked("#1=150\n  #[#1]=#[#1+100] (#[250])\nM30"), ["#[#1]=#[#1+100]"], "the whole code if either could be it");
});

test("nothing is checked without a list, without the machine or with the alert off", () => {
	const source = "#250=1\n#1=251\n#[#1]=2\nM30";
	use({ usableMacros: "" });
	assert.deepEqual(found(source), []);
	use();
	assert.deepEqual(found(source).sort(), ["0:#250", "2:#251"]);
	configurationValues.set(ENABLED, false);
	assert.deepEqual(found(source), []);
	configurationValues.delete(ENABLED);
	configurationValues.delete(CURRENT);
	assert.deepEqual(found(source), []);
});

test("a saved list is tidied, and a mistake in it is refused", () => {
	const save = usableMacros => machine.normalizeMachineProfiles([profile({ usableMacros })])[0].usableMacros;
	assert.equal(save(undefined), "");
	assert.equal(save("  "), "");
	assert.equal(save(" #1 - #33,100 , 0500-999,1001 -,"), "1-33, 100, 500-999, 1001-");
	assert.equal(save("199-100, -33"), "100-199, 0-33");
	for (const bad of ["1-33 100-199", "1-33; 100", "A", "-", "1.5", "1--3", 100]) assert.throws(() => save(bad), /macro/i, String(bad));
	assert.throws(() => save("1,".repeat(501)), /at most 1000/);
});

test("the shared list reader skips what it can't read unless it's strict", () => {
	const ranges = parseMacroRanges("100, x, 1001-");
	assert.deepEqual(ranges, [{ start: 100, end: 100 }, { start: 1001, end: Infinity }]);
	assert.equal(formatMacroRanges(ranges), "100, 1001-");
	assert.throws(() => parseMacroRanges("100, x", { strict: true }), /"x" isn't a macro number or a range/);
	assert.deepEqual([isMacroInRanges("#100", ranges), isMacroInRanges("#101", ranges), isMacroInRanges("#NAME", ranges)], [true, false, undefined]);
});
