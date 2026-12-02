// Drives the "I'm on this machine" commands as a user would: the bottom-bar
// picker, presets, the shop folder, and sharing through files and the
// clipboard. Answers to each prompt are scripted on the fake host.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const { MACHINE_FILE_FORMAT } = require("../src/MetaMachinePresets");

const run = id => host.registered.commands.get(id)();
const machineItem = () => host.statusBarItems.find(item => item.name === "KAIJU Machine");
const labelled = (items, pattern) => items.find(item => pattern.test(item.label));
const currentMachine = document => machine.getMachineModeForDocument(document).machineProfile;
const errors = () => host.messages.filter(message => message.kind === "error").map(message => message.message);
let millProgram;

test.before(async () => {
	configurationValues.clear();
	dialect.setCustomGCodeDialectProfiles([]);
	host.activate();
	millProgram = host.makeTextDocument("T1 M6\nG43 H1 Z50.\nG0 X0 Y0\nG81 X1. Y1. Z-1. R1. F100.\nM30", "mill-program.nc");
	await host.showEditor(millProgram);
});

test.beforeEach(() => {
	host.messages.length = 0;
	host.ui.quickPick = () => undefined;
	host.ui.inputBox = () => undefined;
	host.ui.message = () => undefined;
	host.ui.openDialog = () => undefined;
	host.ui.saveDialog = () => undefined;
});

test("the bottom bar starts on Generic and opens the picker", () => {
	assert.equal(machine.getCurrentMachineId(millProgram), "generic");
	assert.match(machineItem().text, /^\$\(tools\) Generic · Auto \(Mill\)$/, "a confident mill program is read as a mill");
	assert.equal(machineItem().command, "kaijuNC.machine.select");
	assert.equal(machineItem().visible, true);
});

test("sharing Generic is refused with a plain reason", async () => {
	await run("kaijuNC.machine.copy");
	assert.match(errors()[0], /The current machine is Generic\. Add or choose your own machine first\./);
	await run("kaijuNC.machine.paste");
	assert.match(errors()[1], /The clipboard is empty/);
});

test("adding a machine from a preset names it and makes it current", async () => {
	let presetItems;
	host.ui.quickPick = items => {
		presetItems = items;
		return items.find(item => item.preset.preset.id === "haas-ngc-mill");
	};
	host.ui.inputBox = options => {
		assert.equal(options.validateInput(""), "Enter a name.");
		assert.equal(options.validateInput("x".repeat(81)), "Use 80 characters or fewer.");
		return "  Mill 2  ";
	};
	await run("kaijuNC.machine.addFromPreset");
	assert.ok(presetItems.length >= 7, "every preset is offered");
	assert.ok(presetItems.every(item => /· (Documented|Checked|Community|Verified|[A-Za-z ]+)$/.test(item.description)), "each preset shows its type and confidence");
	const added = currentMachine(millProgram);
	assert.equal(added.label, "Mill 2", "the name is trimmed");
	assert.equal(machine.getCurrentMachineId(millProgram), added.id);
	assert.equal(added.basedOn.preset, "haas-ngc-mill");
	assert.match(host.messages.at(-1).message, /Added Mill 2 and made it the current machine/);
	await host.waitFor(() => /Mill 2 · Mill/.test(machineItem().text), "the bottom bar names the new machine");
});

test("the picker lists your machines, marks the current one and switches", async () => {
	let shown;
	host.ui.quickPick = (items, options) => {
		shown = { items, options };
		return items.find(item => item.machineId === "generic");
	};
	await run("kaijuNC.machine.select");
	assert.equal(shown.options.title, "KAIJU: Select Machine");
	const current = labelled(shown.items, /Mill 2/);
	assert.match(current.label, /^\$\(check\) /, "the current machine is ticked");
	assert.match(current.description, /^Mill · /);
	assert.match(current.detail, /based on Haas mill \(NGC\)/);
	for (const action of ["preset", "import", "paste", "edit", "export", "copy"]) assert.ok(shown.items.some(item => item.action === action), `${action} is offered`);
	assert.equal(machine.getCurrentMachineId(millProgram), "generic", "choosing Generic switched back");
	assert.ok(host.statusMessages.some(message => /now on Generic/.test(message)));
});

test("a lathe program puts lathe machines first", async () => {
	host.ui.quickPick = items => items.find(item => item.preset && item.preset.preset.id === "fanuc-lathe-a");
	host.ui.inputBox = () => "Lathe 3";
	await run("kaijuNC.machine.addFromPreset");
	const latheProgram = host.makeTextDocument("G97 S1000 M3\nT0101\nG0 X50. Z2.\nG1 Z-10. F0.2\nM30", "lathe-program.nc");
	await host.showEditor(latheProgram);
	let order;
	host.ui.quickPick = items => { order = items.filter(item => item.action === "use").map(item => item.label.replace(/^\$\([a-z]+\) /, "")); return undefined; };
	await run("kaijuNC.machine.select");
	assert.equal(order[0], "Lathe 3");
	assert.ok(order.indexOf("Mill 2") > order.indexOf("Generic Machine"), "the mill goes after machines that can turn");
	await host.showEditor(millProgram);
	await host.waitFor(() => /Lathe 3 · Lathe Ø · mill program\?/.test(machineItem().text), "a mill program on the lathe is called out in the bottom bar");
	assert.match(machineItem().text, /^\$\(warning\) /);
});

test("copy, then paste, adds a copy without offsets", async () => {
	const lathe = currentMachine(millProgram);
	host.ui.quickPick = items => items.find(item => item.includeOffsets === false);
	await run("kaijuNC.machine.copy");
	const copied = JSON.parse(host.clipboard.text);
	assert.equal(copied.format, MACHINE_FILE_FORMAT);
	assert.equal(copied.machine.label, "Lathe 3");
	assert.equal(copied.machine.workOffsets, undefined, "offsets were left out");
	let shownButtons;
	host.ui.message = (kind, message, options, ...buttons) => {
		shownButtons = buttons;
		assert.equal(options.modal, true, "the preview is a modal");
		assert.match(options.detail, /Lathe Ø/);
		return buttons.find(button => button === "Add as a copy");
	};
	await run("kaijuNC.machine.paste");
	assert.deepEqual(shownButtons, ["Add as a copy", "Add as a copy and use it"], "the same machine is offered as a copy");
	const copies = machine.getMachineProfiles(millProgram).filter(candidate => candidate.label.startsWith("Lathe 3"));
	assert.equal(copies.length, 2);
	assert.equal(machine.getCurrentMachineId(millProgram), lathe.id, "adding a copy doesn't switch machine");
});

test("export writes a machine file; importing a newer revision updates it in place", async () => {
	host.setWorkspaceFolder("/shop");
	const lathe = currentMachine(millProgram);
	host.ui.quickPick = items => items.find(item => item.includeOffsets === true);
	host.ui.saveDialog = options => {
		assert.equal(options.defaultUri.toString(), "file:///shop/Lathe-3.kaiju-machine.json", "a file name from the machine's name");
		return host.makeUri("file:///shop/exported.kaiju-machine.json");
	};
	await run("kaijuNC.machine.export");
	const exported = JSON.parse(host.files.get("file:///shop/exported.kaiju-machine.json"));
	assert.equal(exported.machine.id, lathe.id);
	assert.match(host.messages.at(-1).message, /Exported Lathe 3/);

	exported.machine.revision = 2;
	exported.machine.label = "Lathe 3 (rebuilt)";
	host.files.set("file:///shop/newer.kaiju-machine.json", JSON.stringify(exported));
	host.ui.openDialog = () => [host.makeUri("file:///shop/newer.kaiju-machine.json")];
	host.ui.message = (kind, message, options, ...buttons) => buttons.find(button => button.startsWith("Update"));
	await run("kaijuNC.machine.import");
	const updated = machine.getMachineProfiles(millProgram).find(candidate => candidate.id === lathe.id);
	assert.equal(updated.label, "Lathe 3 (rebuilt)");
	assert.equal(updated.revision, 2);
	assert.equal(errors().length, 0, errors().join("\n"));
});

test("a bad file is refused before anything is saved", async () => {
	const before = machine.getMachineProfiles(millProgram).length;
	host.files.set("file:///shop/broken.kaiju-machine.json", "{ not json");
	host.ui.openDialog = () => [host.makeUri("file:///shop/broken.kaiju-machine.json")];
	await run("kaijuNC.machine.import");
	assert.match(errors()[0], /^KAIJU: /);
	assert.equal(machine.getMachineProfiles(millProgram).length, before);
});

test("machines in the shop folder are offered and added on first use", async () => {
	const shared = machine.makeMachineFromPreset("hurco-isnc-mill", { label: "Shop Hurco", existingIds: new Set() });
	host.files.set("file:///shop/.kaiju/machines/hurco.kaiju-machine.json", JSON.stringify({ format: MACHINE_FILE_FORMAT, machine: shared.machine }));
	host.files.set("file:///shop/.kaiju/machines/broken.kaiju-machine.json", "{");
	let shopItems;
	host.ui.quickPick = items => {
		shopItems = items.filter(item => item.action === "shop");
		return shopItems[0];
	};
	await run("kaijuNC.machine.select");
	assert.equal(shopItems.length, 1, "an unreadable shop file is skipped");
	assert.match(shopItems[0].detail, /^\.kaiju\/machines\/hurco\.kaiju-machine\.json/);
	assert.equal(currentMachine(millProgram).label, "Shop Hurco");
	assert.ok(host.statusMessages.some(message => /from the shop folder/.test(message)));
});

test("the old G-code Profile command opens the machine page on the Controls tab", async () => {
	const original = host.registered.commands.get("kaijuNC.machineProfiles.manage");
	let opened;
	host.registered.commands.set("kaijuNC.machineProfiles.manage", options => { opened = options; });
	try { await run("kaijuNC.gCodeDialect.manage"); } finally { host.registered.commands.set("kaijuNC.machineProfiles.manage", original); }
	assert.deepEqual(opened, { tab: "controls" });
});
