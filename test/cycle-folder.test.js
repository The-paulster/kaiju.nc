// A user's own canned cycles, as files in the shop folder: found, reread when saved, made
// from one of KAIJU's, and explained when they can't be used.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { configurationValues, vscode, makeDocument } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const cycles = require("../src/MetaCannedCycles");
const dialect = require("../src/MetaGCodeDialect");
const machines = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { getBindingTableData } = require("../src/kaijuMachineMode/bindingTable");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-shop-"));
const shop = path.join(root, ".kaiju", "machines");
const opened = [];
const write = (name, text) => fs.writeFileSync(path.join(shop, name), text);
const card = (extra = {}) => JSON.stringify({ format: "kaiju-cycle/1", label: "Ream, feed out", code: "G185", words: { Z: "depth", R: "start", F: "feed" }, ...extra });
const saved = name => host.fire("saveDocument", { languageId: "json", uri: { scheme: "file", fsPath: path.join(shop, name), toString: () => name } });
const ownMachines = document => machines.getMachineProfiles(document).filter(machine => !machines.isBuiltInMachineId(machine.id));
const waitFor = (condition, what) => host.waitFor(condition, what);

test.before(async () => {
	configurationValues.clear();
	fs.mkdirSync(shop, { recursive: true });
	write("ream_cycle_mine.kaiju-cycle.json", card());
	write("ream_cycle_mine.nc", "G1 Z#26 F#9\nG1 Z#18 F#9\nM99\n");
	vscode.workspace.workspaceFolders = [{ uri: { scheme: "file", fsPath: root, toString: () => `file://${root}` }, name: "shop", index: 0 }];
	vscode.workspace.openTextDocument = async uri => { opened.push(path.basename(uri.fsPath)); return makeDocument("", { uri: uri.fsPath }); };
	host.activate();
	await waitFor(() => cycles.getCannedCycle("cycle.ream_cycle_mine")?.file, "the shop's cycle");
});

test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test("a cycle in the shop folder is on the Cycles tab and runs under the code a machine gives it", async () => {
	const { operations, cycles: listed } = getBindingTableData();
	assert.equal(operations["cycle.ream_cycle_mine"].label, "Ream, feed out");
	assert.equal(operations["cycle.ream_cycle_mine"].ownFile, true);
	assert.ok(listed.some(cycle => cycle.id === "cycle.ream_cycle_mine"));
	const document = host.makeTextDocument("G17 G90 G94 G21 G54\nG0 X0. Y0. Z10.\nG99 G185 X5. Z-10. R2. F100.\nX10.\nG80\nM30", "ream.nc");
	await host.showEditor(document);
	await machines.saveMachineProfiles(document, [{ ...machines.makeMachineFromPreset("fanuc-mill", { label: "VMC" }).machine, id: "vmc", bindings: { mill: { "cycle.ream_cycle_mine": { code: 185 } } } }]);
	await machines.setCurrentMachine(document, "vmc");
	const rows = () => motion.analyzeVisionRange(document, undefined, machines.getMotionOptions(document)).rows.filter(row => row.cycleId);
	assert.deepEqual(rows().map(row => `${row.instruction} X${row.end.x} Z${row.end.z}`), ["G0 X5 Z10", "G0 X5 Z2", "G1 X5 Z-10", "G1 X5 Z2", "G0 X10 Z2", "G1 X10 Z-10", "G1 X10 Z2"]);
	// Saving the macro changes the moves, and results made with the old one aren't reused.
	const before = JSON.stringify(machines.getMotionOptions(document));
	write("ream_cycle_mine.nc", "G1 Z#26 F#9\nM99\n");
	await saved("ream_cycle_mine.nc");
	await waitFor(() => rows().filter(row => row.instruction === "G1").length === 2, "the new moves");
	assert.notEqual(JSON.stringify(machines.getMotionOptions(document)), before);
});

test("a machine whose cycle's files are deleted still works, and gets the cycle back", async () => {
	const document = vscode.window.activeTextEditor.document;
	const warnings = () => motion.analyzeVisionRange(document, undefined, machines.getMotionOptions(document)).rows.flatMap(row => row.warnings || []).join();
	fs.renameSync(path.join(shop, "ream_cycle_mine.kaiju-cycle.json"), path.join(shop, "away.txt"));
	await saved("ream_cycle_mine.nc");
	await waitFor(() => !cycles.getCannedCycle("cycle.ream_cycle_mine")?.file, "the cycle is gone");
	assert.equal(machines.getMachineModeForDocument(document).profileError, undefined);
	assert.match(warnings(), /G185: ream_cycle_mine\.kaiju-cycle\.json wasn't found/);
	fs.renameSync(path.join(shop, "away.txt"), path.join(shop, "ream_cycle_mine.kaiju-cycle.json"));
	await saved("ream_cycle_mine.nc");
	await waitFor(() => cycles.getCannedCycle("cycle.ream_cycle_mine")?.file, "the cycle is back");
	assert.doesNotMatch(warnings(), /G185/);
});

test("a card that can't be used is named once, with what to fix", async () => {
	host.messages.length = 0;
	opened.length = 0;
	host.ui.message = (kind, message, choice) => choice;
	write("bad_cycle_mine.kaiju-cycle.json", card({ label: "" }));
	write("bad_cycle_mine.nc", "M99");
	await saved("bad_cycle_mine.nc");
	await waitFor(() => host.messages.length, "the message");
	assert.match(host.messages[0].message, /can't use the canned cycle bad_cycle_mine\. The card needs a "label"/);
	await waitFor(() => opened.length, "its card opens");
	assert.deepEqual(opened, ["bad_cycle_mine.kaiju-cycle.json"]);
	assert.ok(cycles.getCannedCycle("cycle.ream_cycle_mine").file, "the good one still works");
	fs.rmSync(path.join(shop, "bad_cycle_mine.kaiju-cycle.json"));
	fs.rmSync(path.join(shop, "bad_cycle_mine.nc"));
	await saved("bad_cycle_mine.nc");
	await waitFor(() => /wasn't found/.test(dialect.G_CODE_OPERATION_DEFINITIONS["cycle.bad_cycle_mine"].missingReason), "its files are gone");
	assert.equal(getBindingTableData().operations["cycle.bad_cycle_mine"].missing, true, "the Cycles tab lists it only under a code");
	host.ui.message = () => undefined;
	assert.equal(host.messages.length, 1);
});

test("making your own copies one of KAIJU's under a new name, and never writes over a file", async () => {
	const run = () => host.registered.commands.get("kaijuNC.cycle.new")();
	opened.length = 0;
	host.messages.length = 0;
	host.ui.quickPick = items => items.find(item => /^peck_cycle_haas/.test(item.description));
	let asked;
	host.ui.inputBox = options => { asked = options; return options.value; };
	await run();
	assert.equal(asked.value, "peck_cycle_mine");
	assert.match(asked.validateInput("Peck"), /small letters/);
	assert.match(asked.validateInput("peck_cycle_haas"), /already/);
	assert.match(asked.validateInput("peck_cycle_fanuc"), /already/);
	assert.match(asked.validateInput("ream_cycle_mine"), /already/);
	assert.equal(asked.validateInput("other_cycle_mine"), undefined);
	assert.deepEqual(opened, ["peck_cycle_mine.nc", "peck_cycle_mine.kaiju-cycle.json"]);
	const made = cycles.getCannedCycle("cycle.peck_cycle_mine");
	assert.equal(made.label, "Peck drilling - Haas (mine)");
	assert.equal(made.macro, cycles.getCannedCycle("cycle.peck_cycle_haas").macro);
	assert.match(host.messages.at(-1).message, /Made peck_cycle_mine/);
	// A macro with that name that isn't a cycle's.
	write("probe_cycle_mine.nc", "O1 (MINE)");
	host.ui.inputBox = () => "probe_cycle_mine";
	await run();
	assert.equal(host.messages.at(-1).kind, "error");
	assert.equal(fs.readFileSync(path.join(shop, "probe_cycle_mine.nc"), "utf8"), "O1 (MINE)");
	assert.ok(!fs.existsSync(path.join(shop, "probe_cycle_mine.kaiju-cycle.json")));
	// The open program is a mill's, so its cycles come first.
	let listed;
	host.ui.quickPick = items => { listed = items; };
	const count = opened.length;
	await run();
	assert.equal(opened.length, count, "Escape makes nothing");
	assert.deepEqual(listed.filter(item => !item.entry).map(item => item.label), ["Mill", "Lathe"]);
	assert.equal(listed.filter(item => item.entry).length, require("../src/MetaCannedCycles/cards").getCycleLibrary().length, "and every cycle is there");
	// A lathe's cycle is copied with everything its card says.
	host.ui.quickPick = items => items.find(item => /^thread_passes_cycle_fanuc/.test(item.description));
	host.ui.inputBox = options => options.value;
	await run();
	const thread = cycles.getCannedCycle("cycle.thread_passes_cycle_mine");
	assert.deepEqual([thread.mode, thread.runs, thread.ends, Object.keys(thread.firstLine.words)], ["lathe", "once", "start", ["P", "Q", "R"]]);
});

test("a cycle's own files open from the Cycles tab, and a machine's subprogram folder works too", async () => {
	const extra = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-subs-"));
	try {
		fs.writeFileSync(path.join(extra, "face_cycle_mine.kaiju-cycle.json"), card({ label: "Face" }));
		fs.writeFileSync(path.join(extra, "face_cycle_mine.nc"), "G1 Z#26 F#9\nM99");
		const document = vscode.window.activeTextEditor.document;
		await machines.saveMachineProfiles(document, ownMachines(document).map(machine => machine.id === "vmc" ? { ...machine, subprogramFolder: extra } : machine));
		await waitFor(() => cycles.getCannedCycle("cycle.face_cycle_mine")?.file, "the subprogram folder's cycle");
		assert.ok(cycles.getCannedCycle("cycle.ream_cycle_mine").file);
	} finally {
		fs.rmSync(extra, { recursive: true, force: true });
	}
});
