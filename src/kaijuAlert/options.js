// Role: own KAIJU Alert configuration reads. Keep diagnostic construction in
// diagnostics.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");
const { getOrphanAlertOverride } = require("./state");
const {
	getMachineModeForDocument
} = require("../MetaMachineMode");
const { DEFAULT_ARC_RADIUS_TOLERANCE } = require("../MetaMotionEngine");

function getAlertOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.alerts", document.uri);
	const syntaxConfig = vscode.workspace.getConfiguration("kaijuNC.syntax", document.uri);
	const chronobladeConfig = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document.uri);
	const machineMode = getMachineModeForDocument(document);
	const profile = machineMode.profile;
	const machine = machineMode.machineSettings;
	const safetyEnabled = config.get("safety.enabled", getSettingDefault("kaijuNC.alerts.safety.enabled"));

	return {
		warnNonAscii: config.get("nonAscii.enabled", getSettingDefault("kaijuNC.alerts.nonAscii.enabled")),
		warnMultipleCommentParenthesisWarnings: config.get("multipleCommentParenthesisWarnings.enabled", getSettingDefault("kaijuNC.alerts.multipleCommentParenthesisWarnings.enabled")),
		warnDuplicateSequenceNumbers: config.get("duplicateSequenceNumbers.enabled", getSettingDefault("kaijuNC.alerts.duplicateSequenceNumbers.enabled")),
		warnSequenceNumberOrder: config.get("sequenceNumberOrder.enabled", getSettingDefault("kaijuNC.alerts.sequenceNumberOrder.enabled")),
		warnUnmatchedLoops: config.get("unmatchedLoops.enabled", getSettingDefault("kaijuNC.alerts.unmatchedLoops.enabled")),
		warnAdjacentOperators: config.get("adjacentOperators.enabled", getSettingDefault("kaijuNC.alerts.adjacentOperators.enabled")),
		warnMixedAliasMode: config.get("mixedAliasMode.enabled", getSettingDefault("kaijuNC.alerts.mixedAliasMode.enabled")),
		warnUndefinedAliases: config.get("undefinedAliases.enabled", getSettingDefault("kaijuNC.alerts.undefinedAliases.enabled")),
		warnUnresolvedGotos: syntaxConfig.get("unresolvedGotos.enabled", getSettingDefault("kaijuNC.syntax.unresolvedGotos.enabled")),
		warnIllegalArcs: config.get("illegalArcs.enabled", getSettingDefault("kaijuNC.alerts.illegalArcs.enabled")),
		warnUnboundGCodes: config.get("unboundGCodes.enabled", getSettingDefault("kaijuNC.alerts.unboundGCodes.enabled")),
		warnRapidFeed: config.get("rapidFeed.enabled", getSettingDefault("kaijuNC.alerts.rapidFeed.enabled")),
		warnNotSimulated: config.get("notSimulated.enabled", getSettingDefault("kaijuNC.alerts.notSimulated.enabled")),
		warnDuplicateAddresses: config.get("duplicateAddresses.enabled", getSettingDefault("kaijuNC.alerts.duplicateAddresses.enabled")),
		warnMissingFeed: config.get("missingFeed.enabled", getSettingDefault("kaijuNC.alerts.missingFeed.enabled")),
		toolChangeZ: machine?.toolChangeZ,
		toolChangeMaxZ: machine?.toolChangeMaxZ,
		toolChangeZFrame: machine?.toolChangeZFrame,
		safety: safetyEnabled && machine ? {
			maxCuttingFeed: machine.maxCuttingFeed,
			cuttingFeedUnits: machine.cuttingFeedUnits,
			spindleWarningRpm: machine.spindleWarningRpm,
			requireCssLimit: machine.requireCssLimit,
			warnMillSpindleStopped: machine.warnMillSpindleStopped,
			warnLatheSpindleStopped: machine.warnLatheSpindleStopped,
			warnLiveToolStopped: machine.warnLiveToolStopped
		} : undefined,
		warnUsableMacros: config.get("usableMacros.enabled", getSettingDefault("kaijuNC.alerts.usableMacros.enabled")),
		usableMacros: machineMode.machineSettings ? machineMode.machineSettings.usableMacros : "",
		machineLabel: machineMode.machineSettings ? machineMode.machineSettings.label : "",
		warnOrphanMacros: getOrphanAlertsEnabled(document),
		arcTolerance: clampNumber(config.get("illegalArcs.tolerance", DEFAULT_ARC_RADIUS_TOLERANCE), 0, 10, DEFAULT_ARC_RADIUS_TOLERANCE),
		machineMode: profile.id,
		cAxisCoordinates: machineMode.machineSettings && machineMode.machineSettings.cAxisCoordinates,
		cAxisResetOnDisable: machineMode.machineSettings && machineMode.machineSettings.cAxisResetOnDisable,
		gCodeDialectId: machineMode.gCodeDialectId,
		gCodeDialect: machineMode.gCodeDialect,
		defaultFeedMode: profile.defaultFeedMode,
		xAxisMode: machineMode.xAxisMode,
		...machineMode.motionOptions
	};
}

function getOrphanAlertsEnabled(document) {
	const defaultValue = vscode.workspace.getConfiguration("kaijuNC.alerts", document.uri)
		.get("orphanAlerts.enabled", true);
	return getOrphanAlertOverride(document) ?? defaultValue;
}

function clampNumber(value, minimum, maximum, fallback) {
	const number = Number(value);

	return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
}

module.exports = {
	getAlertOptions,
	getOrphanAlertsEnabled
};
