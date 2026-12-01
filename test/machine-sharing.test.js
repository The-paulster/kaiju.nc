const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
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
	assert.ok(presets.length >= 7);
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
	const haasCodes = dialect.normalizeCustomGCodeDialectProfiles([haas.gCodeProfile])[0];
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.backBoring"].code, 77, "Haas back bore is G77");
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.manualBoring"], null, "Haas has no G88");
	assert.equal(haasCodes.bindings.mill["cycle.mill.fanuc.drilling"].code, 81);
	const linuxcnc = machine.makeMachineFromPreset("linuxcnc-mill", { existingIds: new Set() });
	const linuxcncCodes = dialect.normalizeCustomGCodeDialectProfiles([linuxcnc.gCodeProfile])[0];
	assert.equal(linuxcncCodes.bindings.mill["cycle.mill.fanuc.fineBoring"], null, "LinuxCNC G76 is threading, not fine boring");
	assert.equal(machine.makeMachineFromPreset("fanuc-lathe-a", { existingIds: new Set() }).machine.machineMode, "latheDiameter");
});

test("a machine made from a preset gets a unique ID and remembers its preset", () => {
	setup();
	const first = machine.makeMachineFromPreset("fanuc-mill", { label: "Mill 1", existingIds: new Set() });
	const second = machine.makeMachineFromPreset("fanuc-mill", { label: "Mill 1", existingIds: new Set([first.machine.id]) });
	assert.notEqual(first.machine.id, second.machine.id);
	assert.deepEqual(first.machine.basedOn, { preset: "fanuc-mill", version: 1 });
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
	assert.equal(exported.gCodeProfile.bindings.mill["cycle.mill.fanuc.backBoring"].code, 77);
	assert.doesNotMatch(JSON.stringify(exported), /paulster|\/home\/|C:\\\\Users/, "no personal details");
	const parsed = machine.parseMachineFile(JSON.stringify(exported));
	assert.equal(parsed.machine.label, "VF-2");
	assert.equal(parsed.machine.workOffsets.G54.z, -300);
	assert.equal(parsed.machine.workReferenceShift.z, 100);
	const withoutOffsets = machine.parseMachineFile(machine.makeMachineFile(saved, { includeOffsets: false }));
	assert.deepEqual(withoutOffsets.machine.workOffsets, {});
	assert.equal(withoutOffsets.machine.workReferenceShift.z, 0);
});

test("importing the same machine again adds a copy or updates it in place", async () => {
	setup();
	const document = makeDocument("G0 X0", { uri: "update.nc" });
	const made = machine.makeMachineFromPreset("haas-ngc-mill", { label: "VF-2", existingIds: new Set() });
	const saved = await machine.saveMachineFromFile(document, made);
	const copy = await machine.saveMachineFromFile(document, machine.parseMachineFile(machine.makeMachineFile(saved)));
	assert.notEqual(copy.id, saved.id);
	assert.notEqual(copy.gCodeDialectId, saved.gCodeDialectId, "the copy gets its own bindings");
	const newer = machine.parseMachineFile({ ...machine.makeMachineFile(saved), machine: { ...saved, rapidRate: 30000, revision: 2 } });
	const updated = await machine.saveMachineFromFile(document, newer, { replaceId: saved.id });
	assert.equal(updated.id, saved.id);
	assert.equal(updated.rapidRate, 30000);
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
		["x".repeat(1024 * 1024 + 1), /too large/]
	];
	for (const [input, reason] of cases) assert.throws(() => machine.parseMachineFile(input), reason);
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
