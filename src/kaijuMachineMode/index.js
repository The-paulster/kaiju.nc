// Role: own machine/profile commands, notifications, and right-side status-bar
// presentation. Shared profile state and persistence live in MetaMachineMode.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { getSettingDefault } = require("../MetaSettingDefaults");
const { getAliasModeState } = require("../kaijuAlias");
const { getAliasOptions } = require("../kaijuAlias/options");
const { getGCodeDialectProfiles } = require("../MetaGCodeDialect");
const { registerMachineProfileEditor } = require("./machineProfileEditor");
const { registerMachinePicker, describeType, isLatheType } = require("./machinePicker");
const { registerCycleFiles } = require("./cycleFiles");
const {
	MACHINE_MODE_PROFILES,
	initializeMachineMode,
	getMachineModeForDocument,
	inferMachineModeForDocument,
	migrateToCurrentMachine,
	setMachineMode,
	setGCodeDialect,
	forgetUntitledDocument,
	notifyMachineProfilesChanged,
	onDidChangeMachineMode
} = require("../MetaMachineMode");

const MACHINE_MODE_STATUS_COLORS = {
	mill: "#4EC9B0",
	latheRadius: "#DCDCAA",
	latheDiameter: "#CE9178"
};
const ALIAS_STATUS_COLORS = {
	on: "#29c718",
	off: "#8A8A8A",
	mixed: "#ff0037"
};

function registerKaijuMachineMode(context) {
	initializeMachineMode(context);
	for (const profile of Object.values(MACHINE_MODE_PROFILES)) {
		context.subscriptions.push(vscode.commands.registerCommand(`kaijuNC.machineMode.${profile.id}`, async () => {
			const document = getActiveDocument();
			const selected = await setMachineMode(document, profile.id);
			vscode.window.showInformationMessage(document
				? vscode.l10n.t("KAIJU machine mode for this program set to {0}.", localizeMetaText(selected.label, vscode.l10n.bundle))
				: vscode.l10n.t("KAIJU machine mode set to {0}.", localizeMetaText(selected.label, vscode.l10n.bundle)));
		}));
	}
	for (const dialect of getGCodeDialectProfiles()) {
		context.subscriptions.push(vscode.commands.registerCommand(`kaijuNC.gCodeDialect.${dialect.id}`, async () => {
			const document = getActiveDocument();
			const selected = await setGCodeDialect(document, dialect.id);
			vscode.window.showInformationMessage(document
				? vscode.l10n.t("KAIJU G-code profile for this program set to {0}.", localizeMetaText(selected.label, vscode.l10n.bundle))
				: vscode.l10n.t("KAIJU fallback G-code profile set to {0}.", localizeMetaText(selected.label, vscode.l10n.bundle)));
		}));
	}
	context.subscriptions.push(vscode.workspace.onDidCloseTextDocument(document => { void forgetUntitledDocument(document); }));
	registerMachineProfileEditor(context);
	// The old G-code Profile editor's command opens its replacement.
	context.subscriptions.push(vscode.commands.registerCommand("kaijuNC.gCodeDialect.manage", () =>
		vscode.commands.executeCommand("kaijuNC.machineProfiles.manage", { tab: "controls" })));
	registerMachinePicker(context);
	registerCycleFiles(context);
	registerMachineModeStatusBar(context);
	void announceCurrentMachineMigration();
}

// One-time notice when per-file machine choices are folded into one current machine.
async function announceCurrentMachineMigration() {
	try {
		const result = await migrateToCurrentMachine(getActiveDocument());
		if (!result || !result.cleared) return;
		const choice = await vscode.window.showInformationMessage(
			result.chosen
				? vscode.l10n.t("KAIJU now uses one current machine for every program, shown in the bottom bar. Your most-used machine, {0}, is now current. Per-file machine choices were cleared.", result.chosen.label)
				: vscode.l10n.t("KAIJU now uses one current machine for every program, shown in the bottom bar. Per-file machine choices were cleared."),
			vscode.l10n.t("Choose machine")
		);
		if (choice) await vscode.commands.executeCommand("kaijuNC.machine.select");
	} catch (error) {
		vscode.window.showWarningMessage(vscode.l10n.t("KAIJU couldn't update machine selections: {0}", localizeMetaText(error instanceof Error ? error.message : String(error), vscode.l10n.bundle)));
	}
}

function getActiveDocument() {
	const editor = vscode.window.activeTextEditor;
	return editor && editor.document;
}

function registerMachineModeStatusBar(context) {
	const statusBar = {
		machineItem: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90),
		aliasItem: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 89)
	};
	statusBar.machineItem.name = vscode.l10n.t("KAIJU Machine");
	statusBar.aliasItem.name = "KAIJU Alias";
	statusBar.aliasItem.tooltip = vscode.l10n.t("KAIJU Alias mode in the current document");
	context.subscriptions.push(statusBar.machineItem, statusBar.aliasItem);

	const update = () => updateMachineModeStatusBar(statusBar);
	update();
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(update),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (event.document === getActiveDocument()) update();
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.machineProfiles")) notifyMachineProfilesChanged();
			if (event.affectsConfiguration("kaijuNC.gCodeDialect.defaultProfile") || event.affectsConfiguration("kaijuNC.chronoblade.machineMode")) notifyMachineProfilesChanged();
			if (
				event.affectsConfiguration("kaijuNC.chronoblade.machineMode")
				|| event.affectsConfiguration("kaijuNC.gCodeDialect.defaultProfile")
				|| event.affectsConfiguration("kaijuNC.machineProfiles")
				|| event.affectsConfiguration("kaijuNC.alias")
				|| event.affectsConfiguration("kaijuNC.display.statusBarModeColors")
			) update();
		}),
		onDidChangeMachineMode(update)
	);
}

function updateMachineModeStatusBar(statusBar) {
	const document = getActiveDocument();
	if (!document || document.languageId !== "gcode") {
		statusBar.machineItem.hide();
		statusBar.aliasItem.hide();
		return;
	}

	const displayConfig = vscode.workspace.getConfiguration("kaijuNC.display", document.uri);
	const useModeColors = displayConfig.get("statusBarModeColors", getSettingDefault("kaijuNC.display.statusBarModeColors"));
	const view = describeMachineStatus(document);
	statusBar.machineItem.text = view.text;
	statusBar.machineItem.tooltip = view.tooltip;
	statusBar.machineItem.command = view.command;
	statusBar.machineItem.backgroundColor = view.background ? new vscode.ThemeColor(view.background) : undefined;
	statusBar.machineItem.color = useModeColors && !view.background ? MACHINE_MODE_STATUS_COLORS[view.profileId] || MACHINE_MODE_STATUS_COLORS.latheDiameter : undefined;
	statusBar.machineItem.show();

	const aliasState = getAliasModeState(document, getAliasOptions(document));
	statusBar.aliasItem.text = aliasState.mode === "mixed" ? vscode.l10n.t("Alias: Mixed")
		: aliasState.mode === "on" ? vscode.l10n.t("Alias: On") : vscode.l10n.t("Alias: Off");
	statusBar.aliasItem.tooltip = getAliasStatusTooltip(aliasState);
	statusBar.aliasItem.color = useModeColors ? ALIAS_STATUS_COLORS[aliasState.mode] || ALIAS_STATUS_COLORS.off : undefined;
	statusBar.aliasItem.show();
}

// The bottom-bar identity: which machine every program is analysed as.
function describeMachineStatus(document) {
	const machineMode = getMachineModeForDocument(document);
	const machine = machineMode.machineProfile;
	const profile = machineMode.profile;
	if (machineMode.profileError) {
		return {
			text: vscode.l10n.t("$(error) KAIJU: machine unavailable"),
			tooltip: vscode.l10n.t("{0}\nClick to repair it. Analysis is unavailable until then.", localizeMetaText(machineMode.profileError, vscode.l10n.bundle)),
			command: "kaijuNC.machineProfiles.manage",
			background: "statusBarItem.errorBackground",
			profileId: profile.id
		};
	}
	const generic = machine.id === "generic";
	const badge = TYPE_LABELS[profile.id] || profile.label;
	const name = shortenName(machine.shortName || machine.label);
	let text = generic ? vscode.l10n.t("$(tools) Generic · Auto ({0})", badge)
		: machineMode.exampleMachine ? vscode.l10n.t("$(tools) {0} · {1} · example", name, badge)
			: `$(tools) ${name} · ${badge}`;
	let background;
	let mismatch;
	// A program that clearly belongs to the other machine type.
	if (!generic && machine.machineMode !== "auto") {
		const inferred = inferMachineModeForDocument(document);
		if (inferred && inferred.isConfident && isLatheType(inferred.profileId) !== isLatheType(profile.id)) {
			mismatch = isLatheType(inferred.profileId) ? "lathe" : "mill";
			text = mismatch === "lathe" ? vscode.l10n.t("$(warning) {0} · {1} · lathe program?", name, badge)
				: vscode.l10n.t("$(warning) {0} · {1} · mill program?", name, badge);
			background = "statusBarItem.warningBackground";
		}
	}
	return { text, tooltip: makeMachineTooltip(machine, machineMode, mismatch), command: "kaijuNC.machine.select", background, profileId: profile.id };
}

const TYPE_LABELS = Object.freeze({ mill: vscode.l10n.t("Mill"), latheDiameter: vscode.l10n.t("Lathe Ø"), latheRadius: vscode.l10n.t("Lathe R") });

function shortenName(name) {
	const text = String(name || "");
	return text.length > 30 ? `${text.slice(0, 29)}…` : text;
}

function makeMachineTooltip(machine, machineMode, mismatch) {
	const md = new vscode.MarkdownString(undefined, true);
	md.isTrusted = { enabledCommands: ["kaijuNC.machine.select", "kaijuNC.machineProfiles.manage", "kaijuNC.machine.export", "kaijuNC.codex"] };
	const escape = text => String(text).replace(/[\\`*_{}\[\]()#+\-.!|<>]/g, "\\$&");
	const lines = [];
	lines.push(`**${escape(localizeMetaText(machine.label, vscode.l10n.bundle))}**${machine.shortName ? ` ("${escape(machine.shortName)}")` : ""}`);
	if (machine.id === "generic") {
		lines.push(vscode.l10n.t("Generic machine: KAIJU works out mill or lathe from each program (this one looks like {0}).", escape(localizeMetaText(machineMode.profile.label, vscode.l10n.bundle))));
	} else {
		lines.push([escape(describeType(machine)), machine.control ? escape(machine.control) : undefined, escape(machineMode.gCodeDialect.label)].filter(Boolean).join(" · "));
	}
	if (machineMode.exampleMachine) lines.push(vscode.l10n.t("This KAIJU example brings its own machine. Your other programs still use your current machine."));
	if (machine.basedOn) lines.push(vscode.l10n.t("Based on the {0} preset (v{1})", escape(machine.basedOn.preset), machine.basedOn.version));
	if (machine.source) lines.push(machine.checked && machine.checked.onMachine
		? vscode.l10n.t("Source: {0} · checked on the machine", escape(machine.source))
		: vscode.l10n.t("Source: {0}", escape(machine.source)));
	const offsets = machineMode.motionOptions.workOffsets || {};
	const g54 = offsets.G54;
	const shift = machineMode.motionOptions.workReferenceShift || {};
	const axisText = values => ["x", "y", "z"].filter(axis => Number.isFinite(values[axis]) && values[axis] !== 0).map(axis => `${axis.toUpperCase()}${values[axis]}`).join(" ");
	if (g54 && axisText(g54)) lines.push(vscode.l10n.t("Default WCS: G54 {0}", axisText(g54)));
	if (axisText(shift)) lines.push(vscode.l10n.t("Toolsetter offset: {0}", axisText(shift)));
	if (machineMode.workOffsetsSource === "program") lines.push(vscode.l10n.t("This program overrides the work offsets (Vision → Offsets)."));
	if (mismatch) lines.push(mismatch === "lathe"
		? vscode.l10n.t("$(warning) This program looks like a **lathe** program. Switch to a lathe machine if it's for another machine.")
		: vscode.l10n.t("$(warning) This program looks like a **mill** program. Switch to a mill machine if it's for another machine."));
	lines.push(vscode.l10n.t("[Switch machine](command:kaijuNC.machine.select) · [Edit machine](command:kaijuNC.machineProfiles.manage) · [Export](command:kaijuNC.machine.export) · [Codex](command:kaijuNC.codex?%5B%22machineMode%22%5D)"));
	md.appendMarkdown(lines.join("  \n"));
	return md;
}

function getAliasStatusTooltip(aliasState) {
	if (!aliasState.hasAliasDefinitions) return vscode.l10n.t("KAIJU Alias mode: no alias comments found before the first G/M block.");
	if (aliasState.mode === "mixed") return vscode.l10n.t("KAIJU Alias mode: aliases and numeric macros are mixed in this document.");
	return aliasState.mode === "on"
		? vscode.l10n.t("KAIJU Alias mode: aliases are active in this document.")
		: vscode.l10n.t("KAIJU Alias mode: numeric macros are active in this document.");
}

module.exports = { registerKaijuMachineMode, describeMachineStatus };
