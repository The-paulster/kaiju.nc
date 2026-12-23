// Role: the "I'm on this machine" workflow. The bottom-bar picker chooses one
// current machine for every program, and machines move between computers,
// people and shops as *.kaiju-machine.json files (export/import, shop folder,
// clipboard, built-in presets). Validation and saving live in MetaMachineMode.
const vscode = require("vscode");
const {
	getMachineProfiles,
	getMachineProfileState,
	getMachineModeForDocument,
	inferMachineModeForDocument,
	getCurrentMachineId,
	setCurrentMachine,
	makeMachineFromPreset,
	makeMachineFile,
	parseMachineFile,
	saveMachineFromFile,
	saveMachineProfiles,
	isBuiltInMachineId,
	MACHINE_MODE_PROFILES
} = require("../MetaMachineMode");
const { isDeepStrictEqual } = require("util");
const { getMachinePresets, MACHINE_FILE_EXTENSION } = require("../MetaMachinePresets");

const SHOP_FOLDER_SETTING = "shopFolder";
const DEFAULT_SHOP_FOLDER = ".kaiju/machines";

function registerMachinePicker(context) {
	const commands = {
		"kaijuNC.machine.select": selectMachine,
		"kaijuNC.machine.addFromPreset": () => addFromPreset(true),
		"kaijuNC.machine.import": importMachineFile,
		"kaijuNC.machine.export": exportCurrentMachine,
		"kaijuNC.machine.copy": copyCurrentMachine,
		"kaijuNC.machine.paste": pasteMachine
	};
	for (const [command, run] of Object.entries(commands)) {
		context.subscriptions.push(vscode.commands.registerCommand(command, async () => {
			try {
				await run();
			} catch (error) {
				vscode.window.showErrorMessage(`KAIJU: ${error instanceof Error ? error.message : String(error)}`);
			}
		}));
	}
}

function getActiveDocument() {
	const editor = vscode.window.activeTextEditor;
	return editor && editor.document;
}

function describeType(machine) {
	if (machine.machineMode === "auto") return "Auto mill/lathe";
	return TYPE_BADGES[machine.machineMode] || (MACHINE_MODE_PROFILES[machine.machineMode] || {}).label || machine.machineMode;
}

const TYPE_BADGES = Object.freeze({ mill: "Mill", latheDiameter: "Lathe Ø", latheRadius: "Lathe R" });

function isLatheType(machineMode) {
	return machineMode === "latheDiameter" || machineMode === "latheRadius";
}

async function selectMachine() {
	const document = getActiveDocument();
	const currentId = getCurrentMachineId(document);
	const { profiles: machines, errors } = getMachineProfileState(document);
	const shopMachines = await findShopMachines();
	// A program that looks like the other machine type puts matching machines first.
	const inferred = document && document.languageId === "gcode" ? inferMachineModeForDocument(document) : undefined;
	const wantsLathe = inferred && inferred.isConfident ? isLatheType(inferred.profileId) : undefined;
	const rank = machine => wantsLathe === undefined || machine.machineMode === "auto" ? 1 : isLatheType(machine.machineMode) === wantsLathe ? 0 : 2;
	const items = [];
	items.push({ label: "Your machines", kind: vscode.QuickPickItemKind.Separator });
	// Your own machines before the built-in Generic Mill / Generic Lathe of the same rank.
	const fixedBuiltIn = machine => isBuiltInMachineId(machine.id) && machine.machineMode !== "auto" ? 1 : 0;
	for (const machine of [...machines].sort((left, right) => rank(left) - rank(right) || fixedBuiltIn(left) - fixedBuiltIn(right))) {
		items.push({
			label: `${machine.id === currentId ? "$(check)" : "$(tools)"} ${machine.label}`,
			description: [describeType(machine), machine.control].filter(Boolean).join(" · "),
			detail: describeProvenance(machine),
			action: "use",
			machineId: machine.id
		});
	}
	for (const [id, message] of errors) items.push({ label: `$(error) ${id || "Machine without an ID"}`, description: "can't be used", detail: message, action: "edit" });
	if (shopMachines.length) {
		items.push({ label: `Shop machines (${getShopFolder()})`, kind: vscode.QuickPickItemKind.Separator });
		for (const shop of shopMachines) {
			items.push({
				label: `$(organization) ${shop.parsed.machine.label}`,
				description: [describeType(shop.parsed.machine), shop.parsed.machine.control].filter(Boolean).join(" · "),
				detail: `${vscode.workspace.asRelativePath(shop.uri)}${shop.parsed.machine.revision ? ` · revision ${shop.parsed.machine.revision}` : ""}`,
				action: "shop",
				shop
			});
		}
	}
	items.push({ label: "Add or share", kind: vscode.QuickPickItemKind.Separator });
	items.push({ label: "$(add) Add a machine from a preset…", description: `${getMachinePresets().length} presets`, action: "preset" });
	items.push({ label: "$(folder-opened) Import a machine file…", action: "import" });
	items.push({ label: "$(clippy) Paste a machine…", description: "from text copied out of KAIJU", action: "paste" });
	items.push({ label: "$(settings-gear) Edit machines…", action: "edit" });
	items.push({ label: "$(export) Export the current machine…", action: "export" });
	items.push({ label: "$(copy) Copy the current machine as text", action: "copy" });

	const picked = await vscode.window.showQuickPick(items, {
		title: "KAIJU: Select Machine",
		placeHolder: document && getMachineModeForDocument(document).exampleMachine
			? "This KAIJU example keeps its own machine. The one you choose is for your other programs"
			: "Every program is checked, drawn and timed as this machine",
		matchOnDescription: true,
		matchOnDetail: true
	});
	if (!picked) return;
	switch (picked.action) {
		case "use": return useMachine(document, picked.machineId);
		case "shop": return useShopMachine(document, picked.shop);
		case "preset": return addFromPreset(true);
		case "import": return importMachineFile();
		case "paste": return pasteMachine();
		case "edit": return vscode.commands.executeCommand("kaijuNC.machineProfiles.manage");
		case "export": return exportCurrentMachine();
		case "copy": return copyCurrentMachine();
	}
}

function describeProvenance(machine) {
	if (machine.id === "generic") return "Works out mill or lathe from each program; set up your own machine for exact offsets and bindings.";
	if (isBuiltInMachineId(machine.id)) return `Reads every program as a ${describeType(machine).toLowerCase()}, with Generic Machine's settings; use it when automatic detection guesses wrong.`;
	const parts = [];
	if (machine.checked && machine.checked.onMachine) parts.push(`$(pass) checked on the machine${machine.checked.date ? ` ${machine.checked.date}` : ""}`);
	if (machine.basedOn) {
		const preset = getMachinePresets().find(candidate => candidate.preset.id === machine.basedOn.preset);
		parts.push(`based on ${preset ? preset.machine.label : machine.basedOn.preset}`);
	}
	if (machine.source) parts.push(machine.source);
	return parts.join(" · ") || undefined;
}

async function useMachine(document, machineId) {
	const machine = await setCurrentMachine(document, machineId);
	vscode.window.setStatusBarMessage(`KAIJU: now on ${machine ? machine.label : machineId}`, 4000);
}

async function addFromPreset(makeCurrent) {
	const document = getActiveDocument();
	const presets = getMachinePresets();
	const picked = await vscode.window.showQuickPick(presets.map(preset => ({
		label: preset.machine.label,
		description: `${describeType(preset.machine)} · ${preset.preset.confidence}`,
		detail: preset.machine.description,
		preset
	})), { title: "Add a machine from a preset", placeHolder: "Pick the closest match; you can change everything afterwards", matchOnDescription: true, matchOnDetail: true });
	if (!picked) return undefined;
	const label = await vscode.window.showInputBox({
		title: "Name this machine",
		prompt: "The name shown in the bottom bar, for example \"Lathe 3\" or \"Doosan Lynx 2600\".",
		value: picked.preset.machine.label,
		validateInput: value => !value.trim() ? "Enter a name." : value.trim().length > 80 ? "Use 80 characters or fewer." : undefined
	});
	if (label === undefined) return undefined;
	const existingIds = new Set(getMachineProfiles(document).map(machine => machine.id));
	const made = makeMachineFromPreset(picked.preset.preset.id, { label: label.trim(), existingIds });
	const saved = await saveMachineFromFile(document, { machine: made.machine });
	if (makeCurrent) await setCurrentMachine(document, saved.id);
	const choice = await vscode.window.showInformationMessage(
		`Added ${saved.label}${makeCurrent ? " and made it the current machine" : ""}. Set its work offsets and toolsetter offset to match the machine.`,
		"Edit machine"
	);
	if (choice === "Edit machine") await vscode.commands.executeCommand("kaijuNC.machineProfiles.manage");
	return saved;
}

// Shows what's inside before anything is saved; never switches machine itself.
async function confirmAndSave(document, parsed, sourceLabel) {
	const machine = parsed.machine;
	const existing = getMachineProfiles(document).find(candidate => candidate.id === machine.id);
	const sameMachine = existing && (machine.revision || 1) > (existing.revision || 1);
	const details = [
		`${describeType(machine)}${machine.control ? ` · ${machine.control}` : ""}`,
		machine.source ? `Source: ${machine.source}` : undefined,
		machine.bindings ? "Includes its own G-code bindings." : `Uses the built-in ${machine.gCodeDialectId === "dmgMori" ? "DMG MORI" : "FANUC / ISO"} bindings.`,
		machine.workOffsets && Object.keys(machine.workOffsets).length ? "Includes work offsets and the toolsetter offset." : "No work offsets included.",
		sameMachine ? `Updating ${parsed.missingOffsets.length ? "keeps" : "replaces"} the offsets on yours.` : undefined,
		...parsed.warnings
	].filter(Boolean);
	const buttons = sameMachine
		? [`Update ${existing.label} (rev ${existing.revision || 1} → ${machine.revision})`, "Add as a copy"]
		: [existing ? "Add as a copy" : "Add machine", existing ? "Add as a copy and use it" : "Add and use it"];
	const choice = await vscode.window.showInformationMessage(
		`${sourceLabel}: ${machine.label}`,
		{ modal: true, detail: details.join("\n") },
		...buttons
	);
	if (!choice) return undefined;
	const saved = choice.startsWith("Update")
		? await saveMachineFromFile(document, parsed, { replaceId: existing.id })
		: await saveMachineFromFile(document, parsed);
	if (choice.includes("use it")) await setCurrentMachine(document, saved.id);
	vscode.window.setStatusBarMessage(`KAIJU: ${choice.startsWith("Update") ? "updated" : "added"} ${saved.label}`, 4000);
	return saved;
}

async function importMachineFile() {
	const document = getActiveDocument();
	const [uri] = await vscode.window.showOpenDialog({
		title: "Import a KAIJU machine",
		canSelectMany: false,
		filters: { "KAIJU machine": ["json"] }
	}) || [];
	if (!uri) return undefined;
	return confirmAndSave(document, await readMachineFile(uri), "Import");
}

async function readMachineFile(uri) {
	return parseMachineFile(Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8"));
}

async function pasteMachine() {
	const document = getActiveDocument();
	const text = await vscode.env.clipboard.readText();
	if (!text.trim()) throw new Error("The clipboard is empty. Copy a machine in KAIJU first.");
	return confirmAndSave(document, parseMachineFile(text), "Paste");
}

function getCurrentMachine(document) {
	const { machineProfile: machine, profileError } = getMachineModeForDocument(document);
	// A machine that can't be read is only a stand-in here, with none of its settings.
	if (profileError && machine && !getMachineProfileState(document).profiles.some(profile => profile.id === machine.id)) throw new Error(profileError);
	if (!machine || isBuiltInMachineId(machine.id)) {
		throw new Error(`The current machine is ${!machine || machine.id === "generic" ? "Generic" : machine.label}. Add or choose your own machine first.`);
	}
	return machine;
}

async function chooseOffsetSharing() {
	const picked = await vscode.window.showQuickPick([
		{ label: "Include work offsets and the toolsetter offset", detail: "For the same physical machine: another computer, or a backup.", includeOffsets: true },
		{ label: "Leave the offsets out", detail: "For sharing a machine model with another shop or person.", includeOffsets: false }
	], { title: "Share offsets?" });
	return picked && picked.includeOffsets;
}

async function exportCurrentMachine() {
	const document = getActiveDocument();
	const machine = getCurrentMachine(document);
	const includeOffsets = await chooseOffsetSharing();
	if (includeOffsets === undefined) return;
	const fileName = `${machine.label.replace(/[^A-Za-z0-9._ -]+/g, "").trim().replace(/\s+/g, "-") || "machine"}${MACHINE_FILE_EXTENSION}`;
	const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
	const uri = await vscode.window.showSaveDialog({
		title: "Export the current machine",
		defaultUri: folder ? vscode.Uri.joinPath(folder.uri, fileName) : undefined,
		filters: { "KAIJU machine": ["json"] }
	});
	if (!uri) return;
	const revision = await getExportRevision(machine, uri, includeOffsets);
	const text = `${JSON.stringify(makeMachineFile({ ...machine, revision }, { includeOffsets }), null, 2)}\n`;
	await vscode.workspace.fs.writeFile(uri, Buffer.from(text, "utf8"));
	if (revision !== machine.revision) await rememberRevision(document, machine.id, revision);
	vscode.window.showInformationMessage(`Exported ${machine.label}. Anyone can add it with KAIJU: Import a Machine, or drop it in ${getShopFolder()} to share it with your shop.`);
}

// Above the revision of every shared file of this machine that says something else,
// so whoever uses that file gets the update. Revisions rise only on export: saving
// your own changes, such as offsets, must not hide the shop's next file from you.
async function getExportRevision(machine, uri, includeOffsets) {
	const files = [await readMachineFile(uri).catch(() => undefined), ...(await findShopMachines()).map(shop => shop.parsed)]
		.filter(parsed => parsed && parsed.machine.id === machine.id);
	if (!files.length) return machine.revision;
	return Math.max(machine.revision || 1, ...files.map(parsed => (parsed.machine.revision || 1) + (isSameContent(parsed, machine, includeOffsets) ? 0 : 1)));
}

// Whether a machine file holds what exporting this machine would write, whatever the revision.
function isSameContent(parsed, machine, includeOffsets) {
	const content = (source, offsets) => JSON.parse(JSON.stringify({ ...makeMachineFile(source, { includeOffsets: offsets }).machine, revision: undefined }));
	return isDeepStrictEqual(content(parsed.machine, includeOffsets && !parsed.missingOffsets.length), content(machine, includeOffsets));
}

async function rememberRevision(document, id, revision) {
	try {
		const machines = getMachineProfiles(document).filter(machine => !isBuiltInMachineId(machine.id));
		if (machines.some(machine => machine.id === id)) await saveMachineProfiles(document, machines.map(machine => machine.id === id ? { ...machine, revision } : machine));
	} catch {
		// The file is written; the next export reads its revision from there.
	}
}

async function copyCurrentMachine() {
	const document = getActiveDocument();
	const machine = getCurrentMachine(document);
	const includeOffsets = await chooseOffsetSharing();
	if (includeOffsets === undefined) return;
	await vscode.env.clipboard.writeText(JSON.stringify(makeMachineFile(machine, { includeOffsets }), null, 2));
	vscode.window.setStatusBarMessage(`KAIJU: copied ${machine.label} as text`, 4000);
}

function getShopFolder() {
	const configured = vscode.workspace.getConfiguration("kaijuNC.machineProfiles").get(SHOP_FOLDER_SETTING, DEFAULT_SHOP_FOLDER);
	return String(configured || DEFAULT_SHOP_FOLDER).replace(/^[\\/]+|[\\/]+$/g, "") || DEFAULT_SHOP_FOLDER;
}

// Machine files kept in the workspace (a shared folder or git repository).
async function findShopMachines() {
	if (!vscode.workspace.workspaceFolders || !vscode.workspace.workspaceFolders.length) return [];
	const uris = await vscode.workspace.findFiles(`${getShopFolder()}/*${MACHINE_FILE_EXTENSION}`, undefined, 100);
	const found = [];
	for (const uri of uris) {
		try {
			found.push({ uri, parsed: await readMachineFile(uri) });
		} catch {
			// An unreadable shop file is skipped; importing it directly shows why.
		}
	}
	return found.sort((left, right) => left.parsed.machine.label.localeCompare(right.parsed.machine.label));
}

async function useShopMachine(document, shop) {
	const machine = shop.parsed.machine;
	const existing = getMachineProfileState(document).profiles.find(candidate => candidate.id === machine.id);
	let saved = existing, from = "from the shop folder";
	if (!existing) saved = await saveMachineFromFile(document, shop.parsed);
	else if ((machine.revision || 1) > (existing.revision || 1)) saved = await saveMachineFromFile(document, shop.parsed, { replaceId: existing.id });
	else if (!isSameContent(shop.parsed, existing, !shop.parsed.missingOffsets.length)) from = "your copy; the shop's file is different but not newer";
	await setCurrentMachine(document, saved.id);
	vscode.window.setStatusBarMessage(`KAIJU: now on ${saved.label} (${from})`, 4000);
}

module.exports = { registerMachinePicker, describeType, TYPE_BADGES, isLatheType, findShopMachines, getShopFolder };
