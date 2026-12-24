// Role: the user's own canned cycles. Finds their files (a card and a macro each) in the
// shop folder and the machines' subprogram folders, keeps them loaded, and starts a new one
// from one of KAIJU's. What a card means belongs to MetaCannedCycles.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const fs = require("fs");
const path = require("path");
const { setCustomCycles } = require("../MetaGCodeDialect");
const { getCannedCycle } = require("../MetaCannedCycles");
const { CYCLE_FILE_EXTENSION, CYCLE_MACRO_EXTENSION, CYCLE_NAME, getCycleLibrary, parseCycleFiles, makeOwnCard } = require("../MetaCannedCycles/cards");
const { getMotionOptions, getMachineProfileState, notifyMachineProfilesChanged } = require("../MetaMachineMode");
const { getShopFolder } = require("./machinePicker");
// Runs the macros.
require("../MetaCycleMacro");

const MAX_CYCLES = 200;
const MAX_FILE_BYTES = 256 * 1024;
const isCycleFile = file => file.endsWith(CYCLE_FILE_EXTENSION) || file.endsWith(CYCLE_MACRO_EXTENSION);
const changeEmitter = new vscode.EventEmitter();

let loadedText = "";
let lastProblems = "";
let loads = 0;

function registerCycleFiles(context) {
	let watchers = [];
	let watched = "";
	const load = async () => {
		const folders = getCycleFolders();
		const key = JSON.stringify(folders);
		if (key !== watched) {
			watched = key;
			for (const watcher of watchers) watcher.dispose();
			watchers = folders.map(folder => watchFolder(folder, load)).filter(Boolean);
		}
		await loadCycles(folders);
	};
	context.subscriptions.push(
		{ dispose: () => { for (const watcher of watchers) watcher.dispose(); } },
		vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration("kaijuNC.machineProfiles")) void load(); }),
		vscode.workspace.onDidSaveTextDocument(document => {
			const file = document.uri && document.uri.fsPath || "";
			if (isCycleFile(file) && getCycleFolders().some(folder => samePath(folder, path.dirname(file)))) void load();
		}),
		vscode.commands.registerCommand("kaijuNC.cycle.new", async () => {
			try {
				await makeNewCycle(load);
			} catch (error) {
				vscode.window.showErrorMessage(vscode.l10n.t("KAIJU: {0}", error instanceof Error ? error.message : String(error)));
			}
		})
	);
	if (vscode.workspace.onDidChangeWorkspaceFolders) context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => void load()));
	void load();
}

function samePath(left, right) {
	const [a, b] = [path.resolve(left), path.resolve(right)];
	return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

// The shop folder of each open folder, then the folders the machines find programs in.
function getCycleFolders() {
	const roots = (vscode.workspace.workspaceFolders || []).filter(({ uri }) => uri.scheme === "file").map(({ uri }) => uri.fsPath);
	const folders = roots.map(root => path.join(root, getShopFolder()));
	for (const { subprogramFolder } of getMachineProfileState().profiles) {
		if (!subprogramFolder) continue;
		if (path.isAbsolute(subprogramFolder)) folders.push(subprogramFolder);
		else folders.push(...roots.map(root => path.join(root, subprogramFolder)));
	}
	return folders.filter((folder, index) => folders.findIndex(other => samePath(other, folder)) === index);
}

function watchFolder(folder, load) {
	if (!vscode.workspace.createFileSystemWatcher || !vscode.RelativePattern) return undefined;
	const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(folder), `*{${CYCLE_FILE_EXTENSION},${CYCLE_MACRO_EXTENSION}}`));
	let timer;
	// A card and its macro often change together.
	const later = () => { clearTimeout(timer); timer = setTimeout(() => void load(), 200); };
	watcher.onDidCreate(later);
	watcher.onDidChange(later);
	watcher.onDidDelete(later);
	return watcher;
}

async function readText(file) {
	try {
		if ((await fs.promises.stat(file)).size > MAX_FILE_BYTES) return undefined;
		return await fs.promises.readFile(file, "utf8");
	} catch {
		return undefined;
	}
}

async function readFolder(folder) {
	let names;
	try {
		names = await fs.promises.readdir(folder);
	} catch {
		return [];
	}
	return Promise.all(names.filter(name => name.endsWith(CYCLE_FILE_EXTENSION)).sort().slice(0, MAX_CYCLES).map(async file => {
		const name = file.slice(0, -CYCLE_FILE_EXTENSION.length);
		return { name, file: path.join(folder, file), card: await readText(path.join(folder, file)), macro: await readText(path.join(folder, name + CYCLE_MACRO_EXTENSION)) };
	}));
}

async function loadCycles(folders) {
	const turn = ++loads;
	const found = (await Promise.all(folders.map(readFolder))).flat();
	// A later load has started, and reads the same files again.
	if (turn !== loads) return;
	const text = JSON.stringify(found);
	if (text === loadedText) return;
	loadedText = text;
	const names = new Set(getCycleLibrary().map(entry => entry.name));
	const entries = [], problems = [];
	for (const { name, file, card, macro } of found) {
		try {
			if (names.has(name)) throw new Error(vscode.l10n.t("KAIJU or another folder already has a cycle with this name. Rename both of its files."));
			entries.push(Object.assign(parseCycleFiles(name, card, macro), { file }));
			names.add(name);
		} catch (error) {
			problems.push({ name, file, message: error.message });
		}
	}
	setCustomCycles(entries, problems);
	changeEmitter.fire();
	notifyMachineProfilesChanged();
	void showProblems(problems);
}

async function showProblems(problems) {
	const text = JSON.stringify(problems);
	if (text === lastProblems) return;
	lastProblems = text;
	if (!problems.length) return;
	const [{ name, file, message }] = problems;
	const more = problems.length > 1 ? vscode.l10n.t(" {0} more can't be used either.", problems.length - 1) : "";
	const choice = await vscode.window.showWarningMessage(vscode.l10n.t("KAIJU can't use the canned cycle {0}. {1}", name, message) + more, vscode.l10n.t("Open its card"));
	if (choice) await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)));
}

// Opens a cycle's macro, with its card beside it.
async function openCycleFiles(file) {
	const macro = file.slice(0, -CYCLE_FILE_EXTENSION.length) + CYCLE_MACRO_EXTENSION;
	await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(macro)), { preview: false });
	await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false, viewColumn: vscode.ViewColumn.Beside });
}

// KAIJU's own cycles to start from, the open program's kind of machine first.
function listCyclesToCopy() {
	const document = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
	const isLathe = Boolean(document) && String(getMotionOptions(document).machineMode).startsWith("lathe");
	const describe = words => Object.entries(words).map(([letter, meaning]) => `${letter} ${meaning}`).join(", ");
	return (isLathe ? ["lathe", "mill"] : ["mill", "lathe"]).flatMap(mode => [
		{ label: mode === "lathe" ? vscode.l10n.t("Lathe") : vscode.l10n.t("Mill"), kind: vscode.QuickPickItemKind.Separator },
		...getCycleLibrary().filter(entry => entry.mode === mode).map(entry => ({ label: localizeMetaText(entry.label, vscode.l10n.bundle), description: `${entry.name} · G${entry.commonCode}`, detail: describe(entry.words), entry }))
	]);
}

async function makeNewCycle(load) {
	const [folder] = getCycleFolders();
	if (!folder) throw new Error(vscode.l10n.t("Open the folder your programs are in first, or give your machine a subprogram folder. Your cycle's files go there."));
	const picked = await vscode.window.showQuickPick(listCyclesToCopy(),
		{ title: vscode.l10n.t("Make your own canned cycle"), placeHolder: vscode.l10n.t("Start from a copy of the closest one"), matchOnDescription: true, matchOnDetail: true });
	if (!picked) return;
	const name = await vscode.window.showInputBox({
		title: vscode.l10n.t("Name your cycle"),
		prompt: vscode.l10n.t("Used for its two files. Small letters, digits and underscores."),
		value: picked.entry.name.replace(/_[a-z0-9]+$/, "_mine"),
		validateInput: value => !CYCLE_NAME.test(value.trim()) ? vscode.l10n.t("Use small letters, digits and at least one underscore, such as peck_cycle_mine.")
			: getCannedCycle(`cycle.${value.trim()}`) && !getCannedCycle(`cycle.${value.trim()}`).missing || getCycleLibrary().some(entry => entry.name === value.trim()) ? vscode.l10n.t("There is already a cycle with this name.")
				: undefined
	});
	if (name === undefined) return;
	const base = path.join(folder, name.trim());
	await fs.promises.mkdir(folder, { recursive: true });
	// "wx" never writes over a file that is already there.
	await fs.promises.writeFile(base + CYCLE_MACRO_EXTENSION, picked.entry.macro, { flag: "wx" });
	await fs.promises.writeFile(base + CYCLE_FILE_EXTENSION, `${JSON.stringify(makeOwnCard(picked.entry), null, 2)}\n`, { flag: "wx" });
	await load();
	await openCycleFiles(base + CYCLE_FILE_EXTENSION);
	vscode.window.showInformationMessage(vscode.l10n.t("Made {0}. Change its moves in the macro and its words on the card, then give it a code on the machine page's Cycles tab.", name.trim()));
}

module.exports = { registerCycleFiles, openCycleFiles, onDidChangeCycleFiles: changeEmitter.event };
