const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { findCallAt } = require("../src/MetaSubprograms");

const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const DEFAULT_MACHINE = "kaijuNC.machineProfiles.defaultProfile";
const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;

function useMachine(changes) {
	configurationValues.set(MACHINES, [{ ...base, id: "shop", label: "Shop", ...changes }]);
	configurationValues.set(DEFAULT_MACHINE, "shop");
}
test.beforeEach(() => machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } }));
test.afterEach(() => {
	configurationValues.delete(MACHINES);
	configurationValues.delete(DEFAULT_MACHINE);
});

// The line (from 1) the call in the first line with one goes to, at the first
// character of `word`, or at the call's own code.
function lineFor(source, word) {
	const document = typeof source === "string" ? makeDocument(source) : source;
	const lines = document.getText().split("\n");
	const lineNumber = lines.findIndex(line => /M9[78]|G6[567]/.test(line));
	const found = findCallAt(document, lineNumber, lines[lineNumber].search(word || /M9[78]|G6[567]/));
	return found && found.lineNumber + 1;
}

test("a call goes to its program in the same file", () => {
	for (const call of ["M98 P1000", "M98 P1000 L2", "M98 P01000", "/M98P1000", "X10. M98 P1000", "G65 P1000 X1.", "G66 P1000 Z-5.", "G66.1 P1000", "N5 G91 G65 P1000"]) {
		assert.equal(lineFor(`O1\n${call}\nM30\n(SUB)\nO1000 (POCKET)\nM99`), 5, call);
	}
	assert.equal(lineFor("(FIRST)\nO1000\nM99\nO1\nM98 P1000\nM30"), 2, "comments before the first O number are skipped");
});

test("a call goes to its N block", () => {
	assert.equal(lineFor("M98 H21\nM30\nN0021\nM99"), 3);
	assert.equal(lineFor("M98 Q21\nM30\nN21\nM99"), 3);
	assert.equal(lineFor("O1\nN20\nM98 P1000 H20\nM30\nO1000\nN10\nN20\nM99"), 7, "in the called program");
	assert.equal(lineFor("O1\nN20\nM30\nO2\nM98 H20\nM99\nN20"), 7, "in the program the call is in");
	assert.equal(lineFor("M97 P20\nM30\nN20"), undefined);
	useMachine({ m97LocalCall: true });
	assert.equal(lineFor("M97 P20\nM30\nN20"), 3);
});

test("only the call's own words are a link", () => {
	const source = "O1\nG65 P1000 X#1\nM30\nO1000\nM99";
	const found = findCallAt(makeDocument("O1\nG0 X1. G65 P1000 X#1\nM30\nO1000\nM99"), 1, 10);
	assert.deepEqual([found.start, found.end], [7, 16]);
	assert.equal(lineFor(source, /P1000/), 4);
	assert.equal(lineFor(source, /X#1/), undefined, "an argument");
	assert.equal(lineFor("O1\nX10. M98 P2\nM30\nO2", /X10/), undefined, "the rest of the block");
	assert.equal(lineFor("O1\nM98 P2 L3\nM30\nO2", /L3/), undefined);
	assert.equal(lineFor("O1\n(M98 P2)\nM30\nO2"), undefined, "a comment");
	assert.equal(lineFor("O1\nG67\nM30"), undefined);
	const other = makeDocument("O1\nG0 X5.\nM99 P10\nN10");
	for (const line of [1, 2]) assert.equal(findCallAt(other, line, 0), undefined);
});

test("a call to nothing, or to a number in a macro, isn't a link", () => {
	assert.equal(lineFor("O1\nM98 P2\nM30"), undefined);
	assert.equal(lineFor("O1\nM98 P1 H9\nM30"), undefined);
	assert.equal(lineFor("O1\nM98 P#100\nM30\nO2"), undefined);
	assert.equal(lineFor("O1\nM98 P[1+1]\nM30\nO2"), undefined);
	assert.equal(lineFor("O1\nM98\nM30"), undefined);
	assert.equal(lineFor("O1\nM98 <POCKET>\nM30"), undefined);
});

test("long numbers follow the machine's Subprogram numbers setting", () => {
	const source = "O1\nM98 P31000\nM30\nO1000\nM99\nO31000\nM99";
	assert.equal(lineFor(source), 6);
	useMachine({ subprogramNumbers: "repeatsFirst" });
	assert.equal(lineFor(source), 4);
	assert.equal(lineFor(source.replace("M98", "G65")), 6, "G65 has no such numbers");
});

test("a call goes to another file, in the folder or the subprogram folder", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-call-"));
	const file = name => path.join(root, name);
	try {
		fs.mkdirSync(file("jobs"));
		fs.mkdirSync(file("macros"));
		fs.writeFileSync(file("jobs/O2.nc"), "%\n(TWO)\nO0002\nN5\nM99");
		fs.writeFileSync(file("jobs/O3.nc"), "G0 X1.\nM99");
		fs.writeFileSync(file("macros/PROBING.nc"), "O9810\nM99\nO9811\nM99");
		useMachine({ subprogramFolder: file("macros") });
		const go = call => {
			const document = makeDocument(`O1\n${call}\nM30`, { fsPath: file("jobs/MAIN.nc"), fileName: file("jobs/MAIN.nc") });
			const found = findCallAt(document, 1, 0);
			return found && [found.uri && path.basename(found.uri), found.lineNumber + 1];
		};
		assert.deepEqual(go("M98 P2"), ["O2.nc", 3]);
		assert.deepEqual(go("M98 P2 H5"), ["O2.nc", 4]);
		assert.deepEqual(go("M98 P3"), ["O3.nc", 1], "a file named for the program, without its O number");
		assert.deepEqual(go("G65 P9811 Z-3."), ["PROBING.nc", 3]);
		assert.deepEqual(go("M98 P1"), [undefined, 1], "the file itself");
		assert.equal(go("M98 P2 H6"), undefined);
		assert.equal(go("M98 P4"), undefined);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
