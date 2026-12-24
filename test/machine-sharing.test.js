const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { getMachinePreset } = require("../src/MetaMachinePresets");
const dialect = require("../src/MetaGCodeDialect");
const { getMachinePresets, CONFIDENCE_LEVELS, MACHINE_FILE_FORMAT } = require("../src/MetaMachinePresets");

let stored;
function setup() {
	configurationValues.clear();
	dialect.setCustomGCodeDialectProfiles([]);
	stored = new Map();
	machine.initializeMachineMode({ subscriptions: [], workspaceState: {
		get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
		update: async (key, value) => stored.set(key, value)
	} });
}
const profile = (id, options = {}) => ({ ...machine.GENERIC_MACHINE_PROFILE, id, label: id, machineMode: "mill", gCodeDialectId: "fanucIso", ...options });

test("every built-in preset is a valid, sourced machine file", () => {
	setup();
	const presets = getMachinePresets();
	assert.ok(presets.length >= 6);
	for (const preset of presets) {
		assert.equal(preset.format, MACHINE_FILE_FORMAT, preset.file);
		assert.ok(CONFIDENCE_LEVELS.includes(preset.preset.confidence), `${preset.file} confidence`);
		assert.ok(preset.preset.sources.length > 0, `${preset.file} cites a source`);
		assert.ok(preset.machine.control && preset.machine.description, `${preset.file} names its control and explains itself`);
		assert.equal(preset.machine.workOffsets, undefined, "presets never carry work offsets");
		const parsed = machine.parseMachineFile(preset);
		assert.deepEqual(parsed.warnings, [], preset.file);
	}
});

test("presets bind what their sources document", () => {
	setup();
	const haas = machine.makeMachineFromPreset("haas-ngc-mill", { existingIds: new Set() });
	const haasCodes = machine.getMachineCodes(haas.machine);
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.backBoring"].code, 77, "Haas back bore is G77");
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.manualBoring"], null, "Haas has no G88");
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.drilling"].code, 81);
	for (const codes of [haasCodes]) {
		assert.equal(codes.bindings.mill["distance.absolute"].code, 90, "codes a preset doesn't change come from its built-in set");
		assert.equal(codes.bindings.mill["feed.perMinute"].code, 94);
		assert.equal(codes.bindings.mill["cycle.returnInitial"].code, 98);
	}
	assert.equal(machine.makeMachineFromPreset("fanuc-lathe-a", { existingIds: new Set() }).machine.machineMode, "latheDiameter");
});

test("a machine made from a preset that was later removed keeps working", () => {
	setup();
	assert.throws(() => machine.makeMachineFromPreset("linuxcnc-mill"), /isn't available/);
	const { machine: made } = machine.makeMachineFromPreset("fanuc-mill", { label: "Router", existingIds: new Set() });
	const bindings = { mill: { "cycle.mill.fanuc.fineBoring": null, "arc.centerAbsolute": { code: 90.1 } } };
	const [kept] = machine.normalizeMachineProfiles([{ ...made, semicolonMode: "comment", bindings, basedOn: { preset: "linuxcnc-mill", version: 1 } }]);
	assert.equal(kept.semicolonMode, "comment");
	const codes = machine.getMachineCodes(kept);
	assert.equal(codes.bindings.mill["cycle.mill.fanuc.fineBoring"], null);
	assert.equal(codes.bindings.mill["arc.centerAbsolute"].code, 90.1);
});

test("a machine made from a preset gets a unique ID and remembers its preset", () => {
	setup();
	const first = machine.makeMachineFromPreset("fanuc-mill", { label: "Mill 1", existingIds: new Set() });
	const second = machine.makeMachineFromPreset("fanuc-mill", { label: "Mill 1", existingIds: new Set([first.machine.id]) });
	assert.notEqual(first.machine.id, second.machine.id);
	assert.deepEqual(first.machine.basedOn, { preset: "fanuc-mill", version: getMachinePreset("fanuc-mill").preset.version });
	assert.equal(first.machine.subprogramNumbers, "repeatsFirst", "and has its settings");
	assert.equal(first.machine.label, "Mill 1");
	assert.equal(first.machine.shortName, undefined, "a typed name replaces the preset's short name in the bottom bar");
	assert.equal(machine.makeMachineFromPreset("fanuc-mill", { existingIds: new Set() }).machine.shortName, "FANUC mill", "keeping the preset's name keeps its short name");
	assert.throws(() => machine.makeMachineFromPreset("no-such-preset"), /isn't available/);
});

test("export and import round-trip a machine with its own bindings and identity", async () => {
	setup();
	const document = makeDocument("G0 X0", { uri: "share.nc" });
	const made = machine.makeMachineFromPreset("haas-ngc-mill", { label: "VF-2", existingIds: new Set() });
	made.machine.shortName = "VF2";
	made.machine.workOffsets = { G54: { x: -200, y: -100, z: -300, c: 0 } };
	made.machine.workReferenceShift = { x: 0, y: 0, z: 100 };
	const saved = await machine.saveMachineFromFile(document, made);
	assert.equal(machine.getMachineProfiles(document).find(entry => entry.id === saved.id).shortName, "VF2");
	const exported = machine.makeMachineFile(saved);
	assert.equal(exported.format, MACHINE_FILE_FORMAT);
	assert.equal(exported.machine.bindings.mill["cycle.mill.fanuc.backBoring"].code, 77);
	assert.doesNotMatch(JSON.stringify(exported), /paulster|\/home\/|C:\\\\Users/, "no personal details");
	const parsed = machine.parseMachineFile(JSON.stringify(exported));
	assert.equal(parsed.machine.label, "VF-2");
	assert.equal(parsed.machine.workOffsets.G54.z, -300);
	assert.equal(parsed.machine.workReferenceShift.z, 100);
	const withoutOffsets = machine.parseMachineFile(machine.makeMachineFile(saved, { includeOffsets: false }));
	assert.deepEqual(withoutOffsets.machine.workOffsets, {});
	assert.equal(withoutOffsets.machine.workReferenceShift.z, 0);
});

test("a machine's code names are saved and shared with it, and can't make it unusable", () => {
	const names = codeNames => machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "named", label: "Named", codeNames }])[0].codeNames;
	assert.deepEqual(names({ "spindle.clockwise": " Main  spindle\nforward ", "coolant.flood": "", "motion.rapid": 5, "unknown.operation": "x", "motion.linear": "y".repeat(80) }),
		{ "spindle.clockwise": "Main spindle forward", "motion.linear": "y".repeat(60) });
	for (const bad of [undefined, null, "x", 3, []]) assert.deepEqual(names(bad), {});
	const [saved] = machine.normalizeMachineProfiles([{ ...machine.GENERIC_MACHINE_PROFILE, id: "named", label: "Named", codeNames: { "coolant.flood": "Through spindle" } }]);
	assert.deepEqual(machine.parseMachineFile(JSON.stringify(machine.makeMachineFile(saved))).machine.codeNames, { "coolant.flood": "Through spindle" });
	assert.equal(saved.bindings, undefined);
});

test("importing the same machine again adds a copy or updates it in place", async () => {
	setup();
	const document = makeDocument("G0 X0", { uri: "update.nc" });
	const made = machine.makeMachineFromPreset("haas-ngc-mill", { label: "VF-2", existingIds: new Set() });
	const saved = await machine.saveMachineFromFile(document, made);
	const copy = await machine.saveMachineFromFile(document, machine.parseMachineFile(machine.makeMachineFile(saved)));
	assert.notEqual(copy.id, saved.id);
	assert.deepEqual(copy.bindings, saved.bindings, "the codes travel with the machine");
	const newer = machine.parseMachineFile({ ...machine.makeMachineFile(saved), machine: { ...saved, rapidRate: 30000, revision: 2 } });
	const updated = await machine.saveMachineFromFile(document, newer, { replaceId: saved.id });
	assert.equal(updated.id, saved.id);
	assert.equal(updated.rapidRate, 30000);
	// Offsets the file leaves out stay as they are here; those it has replace them.
	const update = async values => {
		const { workOffsets, workReferenceShift, ...rest } = updated;
		const next = await machine.saveMachineFromFile(document, machine.parseMachineFile({ format: MACHINE_FILE_FORMAT, machine: { ...rest, ...values } }), { replaceId: saved.id });
		return [next.workOffsets.G54?.z, next.workReferenceShift.z];
	};
	const shift = z => ({ x: 0, y: 0, z });
	assert.deepEqual(await update({ workOffsets: { G54: { z: -220.5 } }, workReferenceShift: shift(320) }), [-220.5, 320]);
	assert.deepEqual(await update({}), [-220.5, 320]);
	assert.deepEqual(await update({ workReferenceShift: shift(100) }), [-220.5, 100]);
	assert.deepEqual(await update({ workOffsets: {} }), [undefined, 100]);
	assert.equal(machine.getMachineProfiles(document).filter(entry => entry.label === "VF-2").length, 2);
});

test("bad machine files are refused with a plain reason", () => {
	setup();
	const cases = [
		["{", /isn't valid JSON/],
		["[]", /isn't a KAIJU machine file/],
		[{ format: "other" }, /no kaiju-machine format line/],
		[{ format: "kaiju-machine/2", machine: {} }, /newer KAIJU/],
		[{ format: "kaiju-machine/1" }, /no machine in it/],
		[{ format: "kaiju-machine/1", machine: { label: "X", machineMode: "spaceship" } }, /valid machine type/],
		[{ format: "kaiju-machine/1", machine: { label: "X" }, gCodeProfile: {} }, /Export the machine again/],
		["x".repeat(1024 * 1024 + 1), /too large/]
	];
	for (const [input, reason] of cases) assert.throws(() => machine.parseMachineFile(input), reason);
	assert.equal(machine.parseMachineFile("\uFEFF" + JSON.stringify({ format: "kaiju-machine/1", machine: { label: "PowerShell" } })).machine.label, "PowerShell", "a byte order mark is ignored");
	const warned = machine.parseMachineFile({ format: "kaiju-machine/1", extra: 1, machine: { label: "Old", gCodeDialectId: "gone" } });
	assert.match(warned.warnings.join(" "), /Ignored unknown fields: extra/);
	assert.match(warned.warnings.join(" "), /isn't installed here, so it will use FANUC/);
	assert.equal(warned.machine.gCodeDialectId, "fanucIso");
});

test("choosing the current machine applies it to every program and clears per-file choices", async () => {
	setup();
	const a = makeDocument("G0 X0", { uri: "a.nc" });
	const b = makeDocument("G0 X0", { uri: "b.nc" });
	await machine.saveMachineProfiles(a, [profile("mill-1"), profile("mill-2")]);
	await machine.setMachineProfile(a, "mill-1");
	assert.equal(machine.getMachineModeForDocument(a).machineProfile.id, "mill-1");
	assert.equal(machine.getMachineModeForDocument(b).machineProfile.id, "generic");
	await machine.setCurrentMachine(b, "mill-2");
	assert.equal(machine.getMachineModeForDocument(a).machineProfile.id, "mill-2");
	assert.equal(machine.getMachineModeForDocument(b).machineProfile.id, "mill-2");
	assert.ok(stored.get("kaijuMachineMode.profilesByDocument.backup")["a.nc"], "old per-file choices are backed up once");
});

test("first start folds per-file machines into one current machine, once", async () => {
	setup();
	const docs = ["one.nc", "two.nc", "three.nc"].map(uri => makeDocument("G0 X0", { uri }));
	await machine.saveMachineProfiles(docs[0], [profile("lathe-3", { machineMode: "latheDiameter" }), profile("vf2")]);
	await machine.setMachineProfile(docs[0], "lathe-3");
	await machine.setMachineProfile(docs[1], "lathe-3");
	await machine.setMachineProfile(docs[2], "vf2");
	const result = await machine.migrateToCurrentMachine(docs[0]);
	assert.equal(result.cleared, 3);
	assert.equal(result.chosen.id, "lathe-3", "the most-used machine becomes current");
	for (const document of docs) assert.equal(machine.getMachineModeForDocument(document).machineProfile.id, "lathe-3");
	assert.equal(await machine.migrateToCurrentMachine(docs[0]), undefined, "runs only once");
});

test("the bottom bar names the machine, its type, and a program that looks wrong for it", async () => {
	setup();
	const { describeMachineStatus } = require("../src/kaijuMachineMode");
	const millProgram = makeDocument("G90 G17 G43 H1 Z50.\nG81 X5. Y5. Z-10. R2. F100.", { uri: "mill.nc" });
	const latheProgram = makeDocument("G18 G96 S200 M3\nT0101\nG0 X50. Z2.\nG1 U-2. W-10. F0.2", { uri: "lathe.nc" });
	const generic = describeMachineStatus(millProgram);
	assert.match(generic.text, /^\$\(tools\) Generic · Auto \(Mill\)$/);
	await machine.saveMachineProfiles(millProgram, [profile("lynx", { label: "Doosan Lynx 2600SY", shortName: "Lathe 3", machineMode: "latheDiameter", control: "FANUC 0i-TF Plus" })]);
	await machine.setCurrentMachine(millProgram, "lynx");
	const onLathe = describeMachineStatus(latheProgram);
	assert.equal(onLathe.text, "$(tools) Lathe 3 · Lathe Ø");
	assert.equal(onLathe.background, undefined);
	assert.equal(onLathe.command, "kaijuNC.machine.select");
	assert.match(onLathe.tooltip.value, /Doosan Lynx 2600SY.*Lathe 3/s);
	assert.match(onLathe.tooltip.value, /FANUC 0i\\-TF Plus/);
	assert.match(onLathe.tooltip.value, /command:kaijuNC\.machine\.select/);
	const mismatch = describeMachineStatus(millProgram);
	assert.equal(mismatch.text, "$(warning) Lathe 3 · Lathe Ø · mill program?");
	assert.equal(mismatch.background, "statusBarItem.warningBackground");
	// A hand-edited setting can point at a G-code profile that no longer exists.
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile("lynx", { gCodeDialectId: "gone" })]);
	const broken = describeMachineStatus(millProgram);
	assert.match(broken.text, /machine unavailable/);
	assert.equal(broken.background, "statusBarItem.errorBackground");
});

test("a packaged example with a machine file beside it brings that machine, and only there", async () => {
	setup();
	const path = require("node:path");
	const { describeMachineStatus } = require("../src/kaijuMachineMode");
	const examples = path.resolve(__dirname, "../examples");
	const at = (folder, file) => makeDocument("G96 S150 M03\nT0202", { fsPath: path.join(folder, file) });
	const packaged = at(examples, "08-safety-alerts.nc");
	await machine.saveMachineProfiles(packaged, [profile("vf2", { label: "VF-2" })]);
	await machine.setCurrentMachine(packaged, "vf2");
	// A per-file choice, such as the old machine mode commands make, doesn't replace it.
	await machine.setMachineMode(packaged, "mill");

	const mode = machine.getMachineModeForDocument(packaged);
	assert.equal(mode.exampleMachine, true);
	assert.equal(mode.machineProfile.label, "KAIJU safety example lathe");
	assert.equal(mode.profile.id, "latheDiameter");
	assert.equal(mode.machineSettings.toolChangeZ, 100);
	assert.equal(mode.profileError, undefined);
	assert.equal(machine.getCurrentMachineId(packaged), "vf2", "the current machine is unchanged");
	const status = describeMachineStatus(packaged);
	assert.equal(status.text, "$(tools) Safety example · Lathe Ø · example");
	assert.match(status.tooltip.value, /brings its own machine/);

	for (const other of [at(path.join(examples, "copy"), "08-safety-alerts.nc"), at(path.dirname(examples), "08-safety-alerts.nc"), at(examples, "07-showcase.nc")]) {
		const elsewhere = machine.getMachineModeForDocument(other);
		assert.equal(elsewhere.exampleMachine, false);
		assert.equal(elsewhere.machineProfile.id, "vf2");
	}
});

test("codes belong to one machine: changing a duplicate's codes leaves the original alone", async () => {
	setup();
	const document = makeDocument("G0 X0", { uri: "own-codes.nc" });
	const codes = { mill: { "transform.rotationOn": { code: 168 } } };
	await machine.saveMachineProfiles(document, [profile("one", { bindings: codes }), profile("two", { bindings: { mill: { "transform.rotationOn": { code: 268 } } } }), profile("plain")]);
	const [one, two, plain] = machine.getMachineProfiles(document).filter(item => !machine.isBuiltInMachineId(item.id));
	assert.equal(machine.getMachineCodes(one).bindings.mill["transform.rotationOn"].code, 168);
	assert.equal(machine.getMachineCodes(two).bindings.mill["transform.rotationOn"].code, 268);
	assert.equal(machine.getMachineCodes(plain).bindings.mill["transform.rotationOn"].code, 68);
	for (const [id, code] of [["one", 168], ["two", 268], ["plain", 68]]) {
		await machine.setCurrentMachine(document, id);
		const { gCodeDialectId } = machine.getMachineModeForDocument(document);
		assert.equal(dialect.getPreferredGCodeBinding("transform.rotationOn", { machineMode: "mill", gCodeDialectId }).code, code);
	}
});

test("only differences are stored, including codes another function took, and they survive a reload", () => {
	const full = JSON.parse(JSON.stringify(dialect.getGCodeDialectProfile("fanucIso").bindings));
	assert.equal(machine.normalizeMachineProfiles([profile("same", { bindings: full })])[0].bindings, undefined, "an unchanged table stores nothing");
	const [saved] = machine.normalizeMachineProfiles([profile("taken", { bindings: { mill: { "transform.rotationOn": { code: 92 } } } })]);
	assert.equal(saved.bindings.mill["coordinate.positionSet"], null);
	assert.deepEqual(Object.keys(saved.bindings.mill).sort(), ["coordinate.positionSet", "transform.rotationOn"]);
	assert.deepEqual(machine.normalizeMachineProfiles([JSON.parse(JSON.stringify(saved))])[0], saved);
	// Two functions that swap codes both keep them.
	const table = full.mill;
	[table["transform.rotationOn"], table["coordinate.positionSet"]] = [table["coordinate.positionSet"], table["transform.rotationOn"]];
	const swapped = machine.normalizeMachineProfiles([profile("swap", { bindings: full })])[0];
	const { mill } = machine.getMachineCodes(swapped).bindings;
	assert.deepEqual([mill["transform.rotationOn"].code, mill["coordinate.positionSet"].code], [92, 68]);
	assert.throws(() => machine.normalizeMachineProfiles([profile("wrong", { bindings: { drill: {} } })]), /mill and lathe/);
});

test("a machine whose codes are gone doesn't block saving others, and is kept as stored", async () => {
	setup();
	const document = makeDocument("G0 X0", { uri: "legacy.nc" });
	const legacy = { ...profile("old", { gCodeDialectId: "my-custom" }), futureField: "kept" };
	const stored = () => configurationValues.get("kaijuNC.machineProfiles.customProfiles");
	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [legacy]);
	const added = await machine.saveMachineFromFile(document, machine.makeMachineFromPreset("haas-ngc-mill", { label: "New Mill", existingIds: new Set() }));
	assert.equal(added.label, "New Mill");
	assert.deepEqual(stored()[0], legacy, "untouched, byte for byte");

	// The machine page sends the whole list back, through a message.
	const page = () => JSON.parse(JSON.stringify(machine.getMachineProfiles(document).filter(item => !machine.isBuiltInMachineId(item.id))));
	let list = page();
	list[1].rapidRate = 12345;
	await machine.saveMachineProfiles(document, list);
	assert.equal(stored()[1].rapidRate, 12345);
	assert.deepEqual(stored()[0], legacy);

	list = page();
	list[0].rapidRate = 1;
	await assert.rejects(machine.saveMachineProfiles(document, list), /codes old uses are unavailable/);
	await assert.rejects(machine.saveMachineProfiles(document, [...page(), { ...page()[0], id: "old-copy", label: "Old copy" }]), /codes Old copy uses are unavailable/);
	assert.deepEqual(stored()[0], legacy, "a refused save changes nothing");

	list = page();
	list[0].gCodeDialectId = "fanucIso";
	await machine.saveMachineProfiles(document, list);
	assert.equal(stored()[0].gCodeDialectId, "fanucIso", "choosing built-in codes repairs it");

	configurationValues.set("kaijuNC.machineProfiles.customProfiles", [legacy, stored()[1]]);
	await machine.saveMachineProfiles(document, page().slice(1));
	assert.deepEqual(stored().map(entry => entry.label), ["New Mill"], "and it can be deleted");
});
