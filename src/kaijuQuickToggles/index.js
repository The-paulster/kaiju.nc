// Role: own right-click quick setting toggles for high-frequency KAIJU controls.
const vscode = require("vscode");
const { getOrphanAlertsEnabled } = require("../kaijuAlert/options");
const { getMachineModeForDocument } = require("../MetaMachineMode");
const { setOrphanAlertOverride, onDidChangeOrphanAlerts } = require("../kaijuAlert/state");

const TOGGLES = {
	toolChangeZ: {
		commands: [
			"kaijuNC.quickToggle.toolChangeZOn",
			"kaijuNC.quickToggle.toolChangeZOff"
		],
		section: "kaijuNC.alerts",
		key: "toolChangeZ.enabled",
		defaultValue: true,
		contextKey: "kaijuNC.quickToggle.toolChangeZEnabled",
		label: "Tool Change Z Alerts",
		// On does nothing until the machine has a Z to check against.
		noteWhenOn: document => Number.isFinite(getMachineModeForDocument(document).machineSettings?.toolChangeZ)
			? "" : " This machine has no lowest tool change Z yet: set it on the machine page's Machine tab."
	},
	blockDelete: {
		commands: [
			"kaijuNC.quickToggle.blockDeleteOn",
			"kaijuNC.quickToggle.blockDeleteOff"
		],
		section: "kaijuNC.machineProfiles",
		key: "blockDelete",
		defaultValue: false,
		contextKey: "kaijuNC.quickToggle.blockDeleteEnabled",
		label: "Block Delete"
	},
	unboundGCodes: {
		commands: [
			"kaijuNC.quickToggle.unboundGCodesOn",
			"kaijuNC.quickToggle.unboundGCodesOff"
		],
		section: "kaijuNC.alerts",
		key: "unboundGCodes.enabled",
		defaultValue: false,
		contextKey: "kaijuNC.quickToggle.unboundGCodesEnabled",
		label: "Unbound G-code Alerts"
	},
	sequenceNumberOrder: {
		commands: [
			"kaijuNC.quickToggle.sequenceNumberOrderOn",
			"kaijuNC.quickToggle.sequenceNumberOrderOff"
		],
		section: "kaijuNC.alerts",
		key: "sequenceNumberOrder.enabled",
		defaultValue: true,
		contextKey: "kaijuNC.quickToggle.sequenceNumberOrderEnabled",
		label: "Out-of-Order N Alerts"
	}
};

function registerKaijuQuickToggles(context) {
	for (const suffix of ["On", "Off"]) {
		context.subscriptions.push(vscode.commands.registerCommand(`kaijuNC.quickToggle.orphanAlerts${suffix}`, async () => {
			const document = vscode.window.activeTextEditor?.document;
			if (!document || document.languageId !== "gcode") return;
			await setOrphanAlertOverride(document, !getOrphanAlertsEnabled(document));
		}));
	}
	for (const toggle of Object.values(TOGGLES)) {
		for (const command of toggle.commands) {
			context.subscriptions.push(
				vscode.commands.registerCommand(command, async () => {
					await toggleSetting(toggle);
				})
			);
		}
	}

	const update = () => updateQuickToggleContexts();

	update();
	context.subscriptions.push(
		onDidChangeOrphanAlerts(update),
		vscode.window.onDidChangeActiveTextEditor(update),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.alerts.orphanAlerts.enabled") || Object.values(TOGGLES).some(toggle => event.affectsConfiguration(`${toggle.section}.${toggle.key}`))) {
				update();
			}
		})
	);
}

async function toggleSetting(toggle) {
	const editor = vscode.window.activeTextEditor;
	const uri = editor && editor.document ? editor.document.uri : null;
	const config = vscode.workspace.getConfiguration(toggle.section, uri);
	const current = config.get(toggle.key, toggle.defaultValue);
	const target = getUpdateTarget(config, toggle.key);

	await config.update(toggle.key, !current, target);
	await vscode.commands.executeCommand("setContext", toggle.contextKey, !current);
	const note = !current && toggle.noteWhenOn && editor && editor.document ? toggle.noteWhenOn(editor.document) : "";
	vscode.window.showInformationMessage(`${toggle.label}: ${!current ? "On" : "Off"}.${note}`);
}

function updateQuickToggleContexts() {
	const editor = vscode.window.activeTextEditor;
	vscode.commands.executeCommand("setContext", "kaijuNC.quickToggle.orphanAlertsEnabled",
		editor?.document ? !!getOrphanAlertsEnabled(editor.document) : false);
	const uri = editor && editor.document ? editor.document.uri : null;

	for (const toggle of Object.values(TOGGLES)) {
		const value = vscode.workspace
			.getConfiguration(toggle.section, uri)
			.get(toggle.key, toggle.defaultValue);

		vscode.commands.executeCommand("setContext", toggle.contextKey, !!value);
	}
}

function getUpdateTarget(config, key) {
	if (!config || typeof config.inspect !== "function" || !vscode.ConfigurationTarget) {
		return true;
	}

	const inspected = config.inspect(key);

	if (inspected && inspected.workspaceFolderValue !== undefined) {
		return vscode.ConfigurationTarget.WorkspaceFolder;
	}

	if (inspected && inspected.workspaceValue !== undefined) {
		return vscode.ConfigurationTarget.Workspace;
	}

	return vscode.ConfigurationTarget.Global;
}

module.exports = {
	registerKaijuQuickToggles
};
