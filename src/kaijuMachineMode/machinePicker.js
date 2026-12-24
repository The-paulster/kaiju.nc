// Role: the "I'm on this machine" workflow. The bottom-bar picker chooses one
// current machine for every program, and machines move between computers,
// people and shops as *.kaiju-machine.json files (export/import, shop folder,
// clipboard, built-in presets). Validation and saving live in MetaMachineMode.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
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
				vscode.window.showErrorMessage(vscode.l10n.t("KAIJU: {0}", localizeMetaText(error instanceof Error ? error.message : String(error), vscode.l10n.bundle)));
			}
		}));
	}
}

function getActiveDocument() {
	const editor = vscode.window.activeTextEditor;
	return editor && editor.document;
}

function describeType(machine) {
	if (machine.machineMode === "auto") return vscode.l10n.t("Auto mill/lathe");
	return TYPE_BADGES[machine.machineMode] || (MACHINE_MODE_PROFILES[machine.machineMode] || {}).label || machine.machineMode;
}

const TYPE_BADGES = Object.freeze({ mill: vscode.l10n.t("Mill"), latheDiameter: vscode.l10n.t("Lathe Ø"), latheRadius: vscode.l10n.t("Lathe R") });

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
	items.push({ label: vscode.l10n.t("Your machines"), kind: vscode.QuickPickItemKind.Separator });
	// Your own machines before the built-in Generic Mill / Generic Lathe of the same rank.
	const fixedBuiltIn = machine => isBuiltInMachineId(machine.id) && machine.machineMode !== "auto" ? 1 : 0;
	for (const machine of [...machines].sort((left, right) => rank(left) - rank(right) || fixedBuiltIn(left) - fixedBuiltIn(right))) {
		items.push({
			label: `${machine.id === currentId ? "$(check)" : "$(tools)"} ${localizeMetaText(machine.label, vscode.l10n.bundle)}`,
			description: [describeType(machine), machine.control].filter(Boolean).join(" · "),
			detail: describeProvenance(machine),
			action: "use",
			machineId: machine.id
		});
	}
	for (const [id, message] of errors) items.push({ label: `$(error) ${id || "Machine without an ID"}`, description: "can't be used", detail: message, action: "edit" });
	if (shopMachines.length) {
		items.push({ label: vscode.l10n.t("Shop machines ({0})", getShopFolder()), kind: vscode.QuickPickItemKind.Separator });
		for (const shop of shopMachines) {
			items.push({
				label: `$(organization) ${shop.parsed.machine.label}`,
				description: [describeType(shop.parsed.machine), shop.parsed.machine.control].filter(Boolean).join(" · "),
				detail: shop.parsed.machine.revision
					? vscode.l10n.t("{0} · revision {1}", vscode.workspace.asRelativePath(shop.uri), shop.parsed.machine.revision)
					: vscode.workspace.asRelativePath(shop.uri),
				action: "shop",
				shop
			});
		}
	}
	items.push({ label: vscode.l10n.t("Add or share"), kind: vscode.QuickPickItemKind.Separator });
	items.push({ label: vscode.l10n.t("$(add) Add a machine from a preset…"), description: vscode.l10n.t("{0} presets", getMachinePresets().length), action: "preset" });
	items.push({ label: vscode.l10n.t("$(folder-opened) Import a machine file…"), action: "import" });
	items.push({ label: vscode.l10n.t("$(clippy) Paste a machine…"), description: vscode.l10n.t("from text copied out of KAIJU"), action: "paste" });
	items.push({ label: vscode.l10n.t("$(settings-gear) Edit machines…"), action: "edit" });
	items.push({ label: vscode.l10n.t("$(export) Export the current machine…"), action: "export" });
	items.push({ label: vscode.l10n.t("$(copy) Copy the current machine as text"), action: "copy" });

	const picked = await vscode.window.showQuickPick(items, {
		title: vscode.l10n.t("KAIJU: Select Machine"),
		placeHolder: document && getMachineModeForDocument(document).exampleMachine
			? vscode.l10n.t("This KAIJU example keeps its own machine. The one you choose is for your other programs")
			: vscode.l10n.t("Every program is checked, drawn and timed as this machine"),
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
	if (machine.id === "generic") return vscode.l10n.t("Works out mill or lathe from each program; set up your own machine for exact offsets and bindings.");
	if (isBuiltInMachineId(machine.id)) return vscode.l10n.t("Reads every program as a {0}, with Generic Machine's settings; use it when automatic detection guesses wrong.", describeType(machine).toLowerCase());
	const parts = [];
	if (machine.checked && machine.checked.onMachine) parts.push(machine.checked.date ? vscode.l10n.t("$(pass) checked on the machine {0}", machine.checked.date)
		: vscode.l10n.t("$(pass) checked on the machine"));
	if (machine.basedOn) {
		const preset = getMachinePresets().find(candidate => candidate.preset.id === machine.basedOn.preset);
		parts.push(vscode.l10n.t("based on {0}", preset ? preset.machine.label : machine.basedOn.preset));
	}
	if (machine.source) parts.push(machine.source);
	return parts.join(" · ") || undefined;
}

async function useMachine(document, machineId) {
	const machine = await setCurrentMachine(document, machineId);
	vscode.window.setStatusBarMessage(vscode.l10n.t("KAIJU: now on {0}", machine ? machine.label : machineId), 4000);
}

async function addFromPreset(makeCurrent) {
	const document = getActiveDocument();
	const presets = getMachinePresets();
	const picked = await vscode.window.showQuickPick(presets.map(preset => ({
		label: preset.machine.label,
		description: `${describeType(preset.machine)} · ${preset.preset.confidence}`,
		detail: preset.machine.description,
		preset
	})), { title: vscode.l10n.t("Add a machine from a preset"), placeHolder: vscode.l10n.t("Pick the closest match; you can change everything afterwards"), matchOnDescription: true, matchOnDetail: true });
	if (!picked) return undefined;
	const label = await vscode.window.showInputBox({
		title: vscode.l10n.t("Name this machine"),
		prompt: vscode.l10n.t("The name shown in the bottom bar, for example \"Lathe 3\" or \"Doosan Lynx 2600\"."),
		value: picked.preset.machine.label,
		validateInput: value => !value.trim() ? vscode.l10n.t("Enter a name.") : value.trim().length > 80 ? vscode.l10n.t("Use 80 characters or fewer.") : undefined
	});
	if (label === undefined) return undefined;
	const existingIds = new Set(getMachineProfiles(document).map(machine => machine.id));
	const made = makeMachineFromPreset(picked.preset.preset.id, { label: label.trim(), existingIds });
	const saved = await saveMachineFromFile(document, { machine: made.machine });
	if (makeCurrent) await setCurrentMachine(document, saved.id);
	const editMachine = vscode.l10n.t("Edit machine");
	const choice = await vscode.window.showInformationMessage(
		makeCurrent
			? vscode.l10n.t("Added {0} and made it the current machine. Set its work offsets and toolsetter offset to match the machine.", saved.label)
			: vscode.l10n.t("Added {0}. Set its work offsets and toolsetter offset to match the machine.", saved.label),
		editMachine
	);
	if (choice === editMachine) await vscode.commands.executeCommand("kaijuNC.machineProfiles.manage");
	return saved;
}

// Shows what's inside before anything is saved; never switches machine itself.
async function confirmAndSave(document, parsed, sourceLabel) {
	const machine = parsed.machine;
	const existing = getMachineProfiles(document).find(candidate => candidate.id === machine.id);
	const sameMachine = existing && (machine.revision || 1) > (existing.revision || 1);
	const details = [
		`${describeType(machine)}${machine.control ? ` · ${machine.control}` : ""}`,
		machine.source ? vscode.l10n.t("Source: {0}", machine.source) : undefined,
		machine.bindings ? vscode.l10n.t("Includes its own G-code bindings.") : vscode.l10n.t("Uses the built-in {0} bindings.", machine.gCodeDialectId === "dmgMori" ? "DMG MORI" : "FANUC / ISO"),
		machine.workOffsets && Object.keys(machine.workOffsets).length ? vscode.l10n.t("Includes work offsets and the toolsetter offset.") : vscode.l10n.t("No work offsets included."),
		sameMachine ? parsed.missingOffsets.length ? vscode.l10n.t("Updating keeps the offsets on yours.") : vscode.l10n.t("Updating replaces the offsets on yours.") : undefined,
		...parsed.warnings.map(warning => localizeMetaText(warning, vscode.l10n.bundle))
	].filter(Boolean);
	const update = sameMachine ? vscode.l10n.t("Update {0} (rev {1} → {2})", existing.label, existing.revision || 1, machine.revision) : undefined;
	const addAndUse = existing ? vscode.l10n.t("Add as a copy and use it") : vscode.l10n.t("Add and use it");
	const buttons = sameMachine
		? [update, vscode.l10n.t("Add as a copy")]
		: [existing ? vscode.l10n.t("Add as a copy") : vscode.l10n.t("Add machine"), addAndUse];
	const choice = await vscode.window.showInformationMessage(
		sourceLabel === "Import" ? vscode.l10n.t("Import: {0}", machine.label)
			: vscode.l10n.t("Paste: {0}", machine.label),
		{ modal: true, detail: details.join("\n") },
		...buttons
	);
	if (!choice) return undefined;
	const saved = choice === update
		? await saveMachineFromFile(document, parsed, { replaceId: existing.id })
		: await saveMachineFromFile(document, parsed);
	if (choice === addAndUse) await setCurrentMachine(document, saved.id);
	vscode.window.setStatusBarMessage(choice === update ? vscode.l10n.t("KAIJU: updated {0}", saved.label)
		: vscode.l10n.t("KAIJU: added {0}", saved.label), 4000);
	return saved;
}

async function importMachineFile() {
	const document = getActiveDocument();
	const [uri] = await vscode.window.showOpenDialog({
		title: vscode.l10n.t("Import a KAIJU machine"),
		canSelectMany: false,
		filters: { [vscode.l10n.t("KAIJU machine")]: ["json"] }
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
	if (!text.trim()) throw new Error(vscode.l10n.t("The clipboard is empty. Copy a machine in KAIJU first."));
	return confirmAndSave(document, parseMachineFile(text), "Paste");
}

function getCurrentMachine(document) {
	const { machineProfile: machine, profileError } = getMachineModeForDocument(document);
	// A machine that can't be read is only a stand-in here, with none of its settings.
	if (profileError && machine && !getMachineProfileState(document).profiles.some(profile => profile.id === machine.id)) throw new Error(profileError);
	if (!machine || isBuiltInMachineId(machine.id)) {
		throw new Error(!machine || machine.id === "generic"
			? vscode.l10n.t("The current machine is Generic. Add or choose your own machine first.")
			: vscode.l10n.t("The current machine is {0}. Add or choose your own machine first.", localizeMetaText(machine.label, vscode.l10n.bundle)));
	}
	return machine;
}

async function chooseOffsetSharing() {
	const picked = await vscode.window.showQuickPick([
		{ label: vscode.l10n.t("Include work offsets and the toolsetter offset"), detail: vscode.l10n.t("For the same physical machine: another computer, or a backup."), includeOffsets: true },
		{ label: vscode.l10n.t("Leave the offsets out"), detail: vscode.l10n.t("For sharing a machine model with another shop or person."), includeOffsets: false }
	], { title: vscode.l10n.t("Share offsets?") });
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
		title: vscode.l10n.t("Export the current machine"),
		defaultUri: folder ? vscode.Uri.joinPath(folder.uri, fileName) : undefined,
		filters: { [vscode.l10n.t("KAIJU machine")]: ["json"] }
	});
	if (!uri) return;
	const revision = await getExportRevision(machine, uri, includeOffsets);
	const text = `${JSON.stringify(makeMachineFile({ ...machine, revision }, { includeOffsets }), null, 2)}\n`;
	await vscode.workspace.fs.writeFile(uri, Buffer.from(text, "utf8"));
	if (revision !== machine.revision) await rememberRevision(document, machine.id, revision);
	vscode.window.showInformationMessage(vscode.l10n.t("Exported {0}. Anyone can add it with KAIJU: Import a Machine, or drop it in {1} to share it with your shop.", machine.label, getShopFolder()));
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
	vscode.window.setStatusBarMessage(vscode.l10n.t("KAIJU: copied {0} as text", machine.label), 4000);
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
