// Role: own KAIJU Warpaint configuration reads. Keep section storage and
// decoration behavior in index.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");

function getWarpaintOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.warpaint", document && document.uri);

	return {
		enabled: config.get("enabled", getSettingDefault("kaijuNC.warpaint.enabled")),
		backgroundIntensity: clampNumber(config.get("backgroundIntensity", getSettingDefault("kaijuNC.warpaint.backgroundIntensity")), 0, 0.5),
		overviewRulerEnabled: config.get("overviewRuler.enabled", getSettingDefault("kaijuNC.warpaint.overviewRuler.enabled")),
		markerCompositorEnabled: config.get("markerCompositor.enabled", getSettingDefault("kaijuNC.warpaint.markerCompositor.enabled")),
		markerMaxSections: clampInteger(config.get("marker.maxSections", getSettingDefault("kaijuNC.warpaint.marker.maxSections")), 0, 2),
		markerSectionStripeWidth: clampNumber(config.get("marker.sectionStripeWidth", getSettingDefault("kaijuNC.warpaint.marker.sectionStripeWidth")), 1, 12),
		markerToolGap: clampNumber(config.get("marker.toolGap", getSettingDefault("kaijuNC.warpaint.marker.toolGap")), 0, 8),
		markerVerticalOverflow: clampNumber(config.get("marker.verticalOverflow", getSettingDefault("kaijuNC.warpaint.marker.verticalOverflow")), 0, 4)
	};
}

function areToolDecorationsEnabled(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.syntax", document && document.uri);

	return config.get("toolDecorations.enabled", getSettingDefault("kaijuNC.syntax.toolDecorations.enabled"));
}

function clampNumber(value, min, max) {
	const numericValue = Number(value);

	if (!Number.isFinite(numericValue)) {
		return min;
	}

	return Math.max(min, Math.min(max, numericValue));
}

function clampInteger(value, min, max) {
	return Math.round(clampNumber(value, min, max));
}

module.exports = {
	areToolDecorationsEnabled,
	getWarpaintOptions
};
