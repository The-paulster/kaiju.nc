// Role: centralize KAIJU Sense configuration reads and derived machine-profile
// defaults. Keep UI rendering, hovers, status bars, and modal interpretation out
// of this file.
const vscode = require("vscode");
const { getHumanFormatOptions } = require("../MetaHumanFormat");
const { getSettingDefault } = require("../MetaSettingDefaults");
const {
	getMachineModeForDocument
} = require("../MetaMachineMode");

function getSenseOptions(document) {
	const senseConfig = vscode.workspace.getConfiguration("kaijuNC.sense", document.uri);
	const chronobladeConfig = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document.uri);
	const machineMode = getMachineModeForDocument(document);
	const profile = machineMode.profile;

	return {
		enabled: senseConfig.get("enabled", chronobladeConfig.get("enabled", true)),
		statusVerbose: senseConfig.get("statusBarVerbose", getSettingDefault("kaijuNC.sense.statusBarVerbose")),
		statusSyntaxColors: senseConfig.get("statusBarSyntaxColors", getSettingDefault("kaijuNC.sense.statusBarSyntaxColors")),
		modalNames: getModalNames(senseConfig.get("modalNames", getSettingDefault("kaijuNC.sense.modalNames"))),
		m97LocalCall: Boolean(machineMode.machineSettings && machineMode.machineSettings.m97LocalCall),
		codeNames: machineMode.machineSettings ? machineMode.machineSettings.codeNames : {},
		syntaxColoredHoverValues: areHoverValuesColored(document),
		machineMode: profile.id,
		gCodeDialectId: machineMode.gCodeDialectId,
		defaultFeedMode: profile.defaultFeedMode,
		xAxisMode: machineMode.xAxisMode,
		cAxisCoordinates: machineMode.machineSettings && machineMode.machineSettings.cAxisCoordinates,
		cAxisResetOnDisable: machineMode.machineSettings && machineMode.machineSettings.cAxisResetOnDisable,
		cssSurfaceSpeedUnit: senseConfig.get("cssSurfaceSpeedUnit", chronobladeConfig.get("cssSurfaceSpeedUnit", getSettingDefault("kaijuNC.chronoblade.cssSurfaceSpeedUnit"))),
		samples: clampNumber(senseConfig.get("samples", chronobladeConfig.get("samples", getSettingDefault("kaijuNC.chronoblade.samples"))), 12, 500),
		rapidRate: machineMode.machineSettings ? machineMode.machineSettings.rapidRate : clampNumber(senseConfig.get("rapidRate", machineMode.machineProfile.rapidRate), 0, Number.POSITIVE_INFINITY),
		...machineMode.motionOptions,
		humanFormat: getHumanFormatOptions(document)
	};
}

function areHoverValuesColored(document) {
	return vscode.workspace.getConfiguration("kaijuNC.sense", document.uri).get("syntaxColoredHoverValues", getSettingDefault("kaijuNC.sense.syntaxColoredHoverValues"));
}

// Window-scoped: VS Code has one symbol provider for every program.
function areStickySectionsEnabled() {
	return vscode.workspace.getConfiguration("kaijuNC.sense").get("stickySections.enabled", getSettingDefault("kaijuNC.sense.stickySections.enabled"));
}

// What to call a code: the machine's own name, then the setting's.
function getCodeName({ operation, code }, { codeNames = {}, modalNames = {} }) {
	return codeNames[operation] || modalNames[normalizeModalCode(code)] || "";
}

function getModalNames(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return {};
	}

	const names = {};

	for (const [code, label] of Object.entries(value)) {
		const normalizedCode = normalizeModalCode(code);
		const normalizedLabel = typeof label === "string" ? label.trim() : "";

		if (normalizedCode && normalizedLabel) {
			names[normalizedCode] = normalizedLabel;
		}
	}

	return names;
}

function normalizeModalCode(value) {
	const match = String(value || "").trim().toUpperCase().match(/^([GM])0*(\d+(?:\.\d+)?)(?:\s|$)/);

	return match ? `${match[1]}${Number(match[2])}` : "";
}

function clampNumber(value, min, max) {
	const number = Number(value);

	if (!Number.isFinite(number)) {
		return min;
	}

	return Math.max(min, Math.min(max, number));
}

// The current machine's signed-angle rule, for macro values Sense works out itself.
function getSignedAngles(document) {
	return getMachineModeForDocument(document).motionOptions.signedAngles === true;
}

module.exports = {
	areHoverValuesColored,
	getSignedAngles,
	areStickySectionsEnabled,
	getSenseOptions,
	getCodeName,
	getModalNames,
	normalizeModalCode
};
