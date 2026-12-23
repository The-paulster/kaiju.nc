const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { buildExecutionTrace, getDetailedExecutionTrace } = require("../src/MetaExecutionTrace");
const { areProgramFilesCurrent } = require("../src/MetaSubprograms");
const { renderMachineProfilesHtml } = require("../src/kaijuMachineMode/machineProfileEditor");

const DETAIL = { includeDecompositionData: true };
const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const DEFAULT_MACHINE = "kaijuNC.machineProfiles.defaultProfile";
const { shortName, ...base } = machine.GENERIC_MACHINE_PROFILE;

function useFolder(subprogramFolder) {
	configurationValues.set(MACHINES, [{ ...base, id: "shop", label: "Shop", subprogramFolder }]);
	configurationValues.set(DEFAULT_MACHINE, "shop");
}
test.beforeEach(() => machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } }));
test.afterEach(() => {
	configurationValues.delete(MACHINES);
	configurationValues.delete(DEFAULT_MACHINE);
	delete vscode.workspace.getWorkspaceFolder;
	delete vscode.workspace.textDocuments;
});

// Files named "folder/name"; their folders are made.
function withFiles(files, run) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-folder-"));
	const file = name => path.join(root, name);
	try {
		for (const [name, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(file(name)), { recursive: true });
			fs.writeFileSync(file(name), text);
		}
		return run(file);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
}
const openFile = (file, options = {}) => makeDocument(fs.readFileSync(file, "utf8"), { fsPath: file, fileName: file, ...options });
const problemsOf = document => buildExecutionTrace(document, DETAIL).problems.map(problem => problem.message);
// The value of a macro on the line that reads it.
const valueOf = (document, macro, result = buildExecutionTrace(document, DETAIL)) => {
	const line = document.getText().split("\n").findIndex(text => text.startsWith("G0") && text.includes(macro));
	return result.lineMacroHistories.get(`${line}:${macro}`)?.values[0];
};

test("a called program is looked for in its file, then its folder, then the subprogram folder", () => {
	withFiles({
		"jobs/MAIN.nc": "O1\nG65 P9001\nG65 P9002\nG65 P9003\nM98 P9004\nG0 X#101 Y#102 Z#103 F#104\nM30\nO9001\n#101=1\nM99",
		"jobs/O9001.nc": "O9001\n#101=2\nM99",
		"jobs/PATTERNS.nc": "O9002\n#102=2\nM99",
		"macros/O9001.nc": "O9001\n#101=3\nM99",
		"macros/O9002.nc": "O9002\n#102=3\nM99",
		"macros/O9003.nc": "O9003\n#103=3\nG65 P9002\nM99",
		"macros/PROBING.nc": "O9004\n#104=3\nM99"
	}, file => {
		useFolder(file("macros"));
		const document = openFile(file("jobs/MAIN.nc"));
		const result = buildExecutionTrace(document, DETAIL);
		assert.deepEqual(result.problems, []);
		assert.deepEqual(["#101", "#102", "#103", "#104"].map(macro => valueOf(document, macro, result)), [1, 2, 3, 3]);
		assert.deepEqual([...new Set(result.executionEntries.filter(entry => entry.external).map(entry => entry.external.name))], ["PATTERNS.nc", "O9003.nc", "PROBING.nc"], "a macro's own calls are looked for the same way");
	});
});

test("without the folder, its programs aren't found, and the message says where KAIJU looked", () => {
	withFiles({ "jobs/MAIN.nc": "G65 P9003\nM30", "jobs/CALL.nc": "M98 P9003\nM30", "macros/O9003.nc": "O9003\n#103=3\nM99" }, file => {
		const main = openFile(file("jobs/MAIN.nc"));
		const call = openFile(file("jobs/CALL.nc"));
		useFolder("");
		assert.deepEqual(problemsOf(main), ["Skipped this macro call: could not find program O9003 in this file or its folder. Anything it moves or sets is missing."]);
		useFolder(file("jobs"));
		assert.match(problemsOf(main)[0], /in this file or its folder\./, "the program's own folder isn't another one");
		useFolder(file("macros"));
		assert.deepEqual(problemsOf(main), []);
		fs.rmSync(file("macros/O9003.nc"));
		assert.deepEqual(problemsOf(call), ["Could not find program O9003 in this file, its folder or the subprogram folder."]);
		useFolder(file("missing"));
		assert.deepEqual(problemsOf(call), [`Could not find program O9003 in this file, its folder or the subprogram folder. The subprogram folder (${file("missing")}) could not be read.`]);
	});
});

test("a relative folder is from the workspace folder, else from the program", () => {
	withFiles({ "jobs/MAIN.nc": "G65 P9003\nG0 X#103\nM30", "jobs/macros/O9003.nc": "O9003\n#103=1\nM99", "macros/O9003.nc": "O9003\n#103=2\nM99" }, file => {
		const document = openFile(file("jobs/MAIN.nc"));
		useFolder("macros");
		assert.equal(valueOf(document, "#103"), 1);
		vscode.workspace.getWorkspaceFolder = () => ({ uri: { fsPath: file(".") } });
		assert.equal(valueOf(document, "#103"), 2);
	});
});

test("a program that isn't saved yet can still call the subprogram folder", () => {
	withFiles({ "macros/O9003.nc": "O9003\n#103=3\nM99" }, file => {
		const unsaved = makeDocument("G65 P9003\nG0 X#103\nM30");
		Object.assign(unsaved.uri, { scheme: "untitled", fsPath: "Untitled-1" });
		useFolder(file("macros"));
		assert.equal(valueOf(unsaved, "#103"), 3);
		useFolder("macros");
		assert.equal(buildExecutionTrace(unsaved, DETAIL).problems.length, 1, "a relative folder needs somewhere to start");
	});
});

test("a macro opened from the subprogram folder calls its own folder, and not itself", () => {
	withFiles({ "macros/O9001.nc": "O9001\nG65 P9002\nG0 X#102\nM30", "macros/O9002.nc": "O9002\n#102=1\nM99" }, file => {
		useFolder(file("macros"));
		assert.equal(valueOf(openFile(file("macros/O9001.nc")), "#102"), 1);
	});
	withFiles({ "macros/MAIN.nc": "G65 P9002\nM30\n", "other/x.nc": "" }, file => {
		useFolder(file("macros"));
		fs.writeFileSync(file("macros/MAIN.nc"), "O9002\n#102=1\nM99");
		const unsavedCopy = makeDocument("G65 P9002\nM30", { fsPath: file("macros/MAIN.nc"), fileName: file("macros/MAIN.nc") });
		assert.equal(buildExecutionTrace(unsavedCopy, DETAIL).problems.length, 1);
	});
});

test("a trace is run again when the folder, or a file in it, changes", () => {
	withFiles({ "jobs/MAIN.nc": "G65 P9003\nG0 X#103\nM30", "macros/O9003.nc": "O9003\n#103=3\nM99", "other/O9003.nc": "O9003\n#103=4\nM99" }, file => {
		const document = openFile(file("jobs/MAIN.nc"));
		useFolder(file("macros"));
		const first = getDetailedExecutionTrace(document, DETAIL);
		assert.equal(getDetailedExecutionTrace(document, DETAIL), first, "nothing changed");
		useFolder(file("other"));
		const second = getDetailedExecutionTrace(document, DETAIL);
		assert.deepEqual([first, second].map(result => valueOf(document, "#103", result)), [3, 4]);
		fs.writeFileSync(file("jobs/O9003.nc"), "O9003\n#103=55\nM99");
		assert.equal(areProgramFilesCurrent(document, second.programFiles), false, "the real one now comes first");
		assert.equal(valueOf(document, "#103", getDetailedExecutionTrace(document, DETAIL)), 55);
		fs.rmSync(file("jobs/O9003.nc"));
		vscode.workspace.textDocuments = [makeDocument("O9003\n#103=7\nM99", { fsPath: file("other/O9003.nc"), fileName: file("other/O9003.nc"), version: 3 })];
		assert.equal(valueOf(document, "#103", getDetailedExecutionTrace(document, DETAIL)), 7, "an open file is read from the editor");
	});
});

test("the folder is a machine setting, and stays out of machine files", async () => {
	const normalize = subprogramFolder => machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", subprogramFolder }])[0].subprogramFolder;
	assert.deepEqual([normalize(undefined), normalize(" C:/macros "), normalize("")], ["", "C:/macros", ""]);
	assert.throws(() => normalize(5), /folder path/);
	const [made] = machine.normalizeMachineProfiles([{ ...base, id: "shop", label: "Shop", subprogramFolder: "C:/macros" }]);
	const file = machine.makeMachineFile(made);
	assert.equal("subprogramFolder" in file.machine, false);
	assert.equal(machine.parseMachineFile({ ...file, machine: { ...file.machine, subprogramFolder: "//server/share" } }).machine.subprogramFolder, "", "nor is one in a file used");

	useFolder("C:/macros");
	const newer = machine.parseMachineFile(machine.makeMachineFile({ ...made, rapidRate: 5 }));
	const document = makeDocument("");
	const updated = await machine.saveMachineFromFile(document, newer, { replaceId: "shop" });
	assert.deepEqual([updated.rapidRate, updated.subprogramFolder], [5, "C:/macros"], "an update keeps this computer's folder");

	const html = renderMachineProfilesHtml({ profiles: [made], dialects: [], defaultId: "shop", currentId: "shop" });
	assert.match(html, /id="subprogramFolder"/);
	assert.match(html, /'subprogramFolder',/);
});

test("a called file that was closed, posted again and reopened runs its new text", async () => {
	const { decomposeDocument } = require("../src/kaijuDecomposition");
	const { attachTraceOutputLines } = require("../src/MetaExecutionTrace");
	await withFilesAsync({ "MAIN.nc": "O1\nG90 G0 X0. Y0. Z5.\nM98 P2000\nG0 X60.\nM30", "O2000.nc": "O2000\nG1 Z-1. F100.\nX10.\n#5=1\nX20.\nM99" }, async file => {
		const main = openFile(file("MAIN.nc"));
		const run = () => getDetailedExecutionTrace(main, DETAIL);
		const plunge = trace => trace.executionEntries.find(entry => entry.external && /^G1/.test(entry.sourceLine)).sourceLine;
		vscode.workspace.textDocuments = [main, openFile(file("O2000.nc"))];
		const first = run();
		assert.equal(plunge(first), "G1 Z-1. F100.");
		assert.equal(run(), first, "nothing changed");
		// Each move of the called file shows its own code, not the next one's.
		attachTraceOutputLines(first, (await decomposeDocument(main, { promptForUnknownMacros: false, executionTrace: first })).decompositionLines);
		assert.deepEqual(first.executionEntries.filter(entry => Number.isFinite(entry.decompositionLineNumber) && /^[GXZ]/.test(entry.sourceLine)).map(entry => `${entry.sourceLine}|${entry.traceLine}`),
			["G90 G0 X0. Y0. Z5.|G90 G00 X0.000 Y0.000 Z5.000", "G1 Z-1. F100.|G01 Z-1.000 F100.000", "X10.|X10.000", "X20.|X20.000", "G0 X60.|G00 X60.000"]);
		fs.writeFileSync(file("O2000.nc"), "O2000\nG1 Z-9. F100.\nM99");
		// Only the editor tab was closed and opened again; its version starts at 1 again.
		vscode.workspace.textDocuments = [main, openFile(file("O2000.nc"))];
		assert.equal(areProgramFilesCurrent(main, first.programFiles), false);
		assert.equal(plunge(run()), "G1 Z-9. F100.");
	});
});

async function withFilesAsync(files, run) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-folder-"));
	try {
		for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
		await run(name => path.join(root, name));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
}
