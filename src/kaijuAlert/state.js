// Alert owns saved per-file preferences; consumers use this API rather than storage.
const vscode = require("vscode");
const changes = new vscode.EventEmitter();
const STORAGE_KEY = "kaijuAlert.orphanAlertsByDocument";
let alertContext;

function initializeAlertState(context) {
	alertContext = context;
}

function getOrphanAlertOverride(document) {
	const values = alertContext?.workspaceState?.get(STORAGE_KEY, {}) || {};
	const value = values[document.uri.toString()];
	return typeof value === "boolean" ? value : undefined;
}

async function setOrphanAlertOverride(document, enabled) {
	if (!alertContext?.workspaceState) return;
	const values = { ...alertContext.workspaceState.get(STORAGE_KEY, {}) };
	if (typeof enabled === "boolean") values[document.uri.toString()] = enabled;
	else delete values[document.uri.toString()];
	await alertContext.workspaceState.update(STORAGE_KEY, values);
	changes.fire(document);
}

module.exports = {
	initializeAlertState, getOrphanAlertOverride, setOrphanAlertOverride,
	onDidChangeOrphanAlerts: changes.event
};
