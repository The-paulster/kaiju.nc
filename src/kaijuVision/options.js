// Role: own KAIJU Vision configuration reads. Keep report rendering and webview
// behavior in webview.js.
const vscode = require("vscode");
const { getHumanFormatOptions } = require("../MetaHumanFormat");
const { getSettingDefault } = require("../MetaSettingDefaults");
const {
	getConfiguredValue,
	getMachineModeForDocument
} = require("../MetaMachineMode");

const VISION_PLANES = new Set(["xy", "yx", "xz", "zx", "yz", "zy"]);
const AUTO_VISION_PLANE = "auto";
// Chosen in the report only; never a configured or Auto default.
const ISOMETRIC_VISION_PLANE = "iso";
const UNROLLED_VISION_PLANE = "unrolled";

function getVisionOptions(document, rawOptions = {}) {
	const config = vscode.workspace.getConfiguration("kaijuNC.vision", document.uri);
	const chronobladeConfig = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document.uri);
	const machineMode = getMachineModeForDocument(document);
	const profile = machineMode.profile;
	const defaultPlane = getDefaultVisionPlane(config, profile);

	return {
		offsetsDirty: rawOptions.offsetsDirty === true,
		offsetPanelOpen: rawOptions.offsetPanelOpen === true,
		workOffsetsSource: machineMode.workOffsetsSource,
		analysisMode: rawOptions.analysisMode === "asWritten" ? "asWritten" : "trace",
		showTraceLine: rawOptions.showTraceLine !== false,
		plane: VISION_PLANES.has(rawOptions.plane) || rawOptions.plane === ISOMETRIC_VISION_PLANE || rawOptions.plane === UNROLLED_VISION_PLANE
			? rawOptions.plane
			: normalizeVisionPlane(getConfiguredValue(config, "plane", AUTO_VISION_PLANE), defaultPlane),
		useToolColors: rawOptions.useToolColors === true,
		useDepthColors: rawOptions.useDepthColors === true && rawOptions.useToolColors !== true,
		referenceFrame: normalizeVisionReferenceFrame(rawOptions.referenceFrame),
		initialPosition: normalizeVisionInitialPosition(rawOptions.initialPosition),
		machineMode: profile.id,
		gCodeDialectId: machineMode.gCodeDialectId,
		defaultFeedMode: profile.defaultFeedMode,
		xAxisMode: machineMode.xAxisMode,
		cAxisCoordinates: machineMode.machineSettings && machineMode.machineSettings.cAxisCoordinates,
		cAxisResetOnDisable: machineMode.machineSettings && machineMode.machineSettings.cAxisResetOnDisable,
		xzOrientation: config.get("xzOrientation", getSettingDefault("kaijuNC.vision.xzOrientation")),
		xyOrientation: config.get("xyOrientation", getSettingDefault("kaijuNC.vision.xyOrientation")),
		zyOrientation: config.get("zyOrientation", getSettingDefault("kaijuNC.vision.zyOrientation")),
		cssSurfaceSpeedUnit: getConfiguredValue(config, "cssSurfaceSpeedUnit", chronobladeConfig.get("cssSurfaceSpeedUnit", getSettingDefault("kaijuNC.chronoblade.cssSurfaceSpeedUnit"))),
		samples: clampNumber(config.get("samples", chronobladeConfig.get("samples", getSettingDefault("kaijuNC.chronoblade.samples"))), 12, 500),
		compactPanelWidth: clampNumber(config.get("compactPanelWidth", getSettingDefault("kaijuNC.vision.compactPanelWidth")), 0.25, 0.8),
		zoomStep: clampNumber(config.get("zoomStep", getSettingDefault("kaijuNC.vision.zoomStep")), 1.01, 5),
		wheelZoomStep: clampNumber(config.get("wheelZoomStep", getSettingDefault("kaijuNC.vision.wheelZoomStep")), 1.01, 5),
		rapidRate: machineMode.machineSettings ? machineMode.machineSettings.rapidRate : clampNumber(config.get("rapidRate", machineMode.machineProfile.rapidRate), 0, Number.POSITIVE_INFINITY),
		...machineMode.motionOptions,
		workOffsets: normalizeVisionWorkOffsets(rawOptions.workOffsets ?? machineMode.motionOptions.workOffsets),
		lineThickness: clampNumber(config.get("lineThickness", getSettingDefault("kaijuNC.vision.lineThickness")), 0.1, 5),
		arrowSize: clampNumber(config.get("arrowSize", getSettingDefault("kaijuNC.vision.arrowSize")), 0.1, 5),
		endpointSize: clampNumber(config.get("endpointSize", getSettingDefault("kaijuNC.vision.endpointSize")), 1, 24),
		mergedSemanticEndpointScale: clampNumber(config.get("mergedSemanticEndpointScale", getSettingDefault("kaijuNC.vision.mergedSemanticEndpointScale")), 1, 4),
		startPointSize: clampNumber(config.get("startPointSize", getSettingDefault("kaijuNC.vision.startPointSize")), 1, 24),
		labelFontSize: clampNumber(config.get("labelFontSize", getSettingDefault("kaijuNC.vision.labelFontSize")), 5, 32),
		labelOffset: clampNumber(config.get("labelOffset", getSettingDefault("kaijuNC.vision.labelOffset")), 0, 80),
		trimLabelTrailingZeros: config.get("trimLabelTrailingZeros", getSettingDefault("kaijuNC.vision.trimLabelTrailingZeros")) !== false,
		playbackMacroSignificantFiguresOnly: config.get("playbackMacroSignificantFiguresOnly", getSettingDefault("kaijuNC.vision.playbackMacroSignificantFiguresOnly")) === true,
		pointMergeDistance: clampNumber(config.get("pointMergeDistance", getSettingDefault("kaijuNC.vision.pointMergeDistance")), 0, 80),
		labelCacheMB: clampNumber(config.get("labelCacheMB", getSettingDefault("kaijuNC.vision.labelCacheMB")), 0, 512),
		renderer: normalizeVisionRenderer(config.get("renderer", getSettingDefault("kaijuNC.vision.renderer"))),
		compassSize: clampNumber(config.get("compassSize", getSettingDefault("kaijuNC.vision.compassSize")), 24, 220),
		compassOffsetX: clampNumber(config.get("compassOffsetX", getSettingDefault("kaijuNC.vision.compassOffsetX")), 0, 240),
		compassOffsetY: clampNumber(config.get("compassOffsetY", getSettingDefault("kaijuNC.vision.compassOffsetY")), 0, 240),
		humanFormat: getHumanFormatOptions(document)
	};
}

// Chronoblade's own settings for its times. A machine's CSS unit comes first.
function getChronobladeTimingOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document.uri);
	return {
		samples: clampNumber(config.get("samples", getSettingDefault("kaijuNC.chronoblade.samples")), 12, 500),
		...(getMachineModeForDocument(document).machineSettings ? {} : { cssSurfaceSpeedUnit: config.get("cssSurfaceSpeedUnit", getSettingDefault("kaijuNC.chronoblade.cssSurfaceSpeedUnit")) })
	};
}

function normalizeVisionRenderer(value) {
	return value === "canvas" ? "canvas" : "webgl";
}

const VISION_COORDINATE_FRAME_CODES = ["G53", "G54", "G55", "G56", "G57", "G58", "G59"];

function normalizeVisionReferenceFrame(value) {
	return VISION_COORDINATE_FRAME_CODES.includes(value) ? value : "G53";
}

function normalizeVisionInitialPosition(value = {}) {
	return {
		coordinateSystem: normalizeVisionReferenceFrame(value.coordinateSystem),
		x: normalizeOffsetAxis(value.x),
		y: normalizeOffsetAxis(value.y),
		z: normalizeOffsetAxis(value.z)
	};
}

function normalizeVisionWorkOffsets(rawOffsets = {}) {
	const offsets = {};

	for (const code of VISION_COORDINATE_FRAME_CODES) {
		const raw = rawOffsets && rawOffsets[code] ? rawOffsets[code] : {};
		offsets[code] = {
			showZeroLines: code === "G53" ? raw.showZeroLines !== false : raw.showZeroLines === true,
			x: normalizeOffsetAxis(raw.x),
			y: normalizeOffsetAxis(raw.y),
			z: normalizeOffsetAxis(raw.z),
			c: normalizeOffsetAxis(raw.c),
			note: typeof raw.note === "string" ? raw.note : ""
		};
	}

	return offsets;
}

function normalizeOffsetAxis(value) {
	const number = Number(value);

	return Number.isFinite(number) ? number : 0;
}
function getDefaultVisionPlane(config, profile) {
	const profileSetting = {
		mill: "defaultPlaneMill",
		latheRadius: "defaultPlaneLatheRadius",
		latheDiameter: "defaultPlaneLatheDiameter"
	}[profile && profile.id] || "defaultPlaneLatheDiameter";
	const fallback = profile && profile.id === "mill" ? "xy" : "zx";

	return normalizeVisionPlane(config.get(profileSetting, fallback), fallback);
}

function normalizeVisionPlane(value, fallback = "zx") {
	if (value === AUTO_VISION_PLANE) {
		return fallback;
	}

	return VISION_PLANES.has(value) ? value : fallback;
}

function clampNumber(value, min, max) {
	const number = Number(value);

	if (!Number.isFinite(number)) {
		return min;
	}

	return Math.max(min, Math.min(max, number));
}

module.exports = {
	getVisionOptions,
	getChronobladeTimingOptions,
	normalizeVisionWorkOffsets,
	normalizeVisionReferenceFrame,
	normalizeVisionInitialPosition,
	UNROLLED_VISION_PLANE,
	VISION_COORDINATE_FRAME_CODES
};
