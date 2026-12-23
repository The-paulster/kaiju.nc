// Role: the timed steps of Vision's real-time playback. Every time is Chronoblade's
// analysis in ../MetaMotionEngine.js; webview.js plays them.
const { getMachineModeForDocument } = require("../MetaMachineMode");
const { analyzeChronobladeRange } = require("../MetaMotionEngine");
const { numberLineRuns } = require("./link");
const { getChronobladeTimingOptions } = require("./options");

// [executionIndex, isMotion, seconds, callLines] for each move and wait, in order.
// seconds is null where unknown. `options` are Vision's, with its execution trace.
function makePlaybackSteps(document, range, options) {
	// Chronoblade has no assumed start, so its first moves take no travel from one.
	const { rows } = analyzeChronobladeRange(document, range, { ...options, ...getTimingOptions(document), initialPosition: undefined });
	numberLineRuns(rows, options.executionTrace.executionEntries);
	return rows.filter(row => row.type !== "label")
		.map(row => [row.executionIndex, row.type === "motion", Number.isFinite(row.timeSeconds) ? row.timeSeconds : null, row.callLines]);
}

// The machine times Chronoblade uses that Vision's report doesn't need.
function getTimingOptions(document) {
	const { machineProfile } = getMachineModeForDocument(document);
	return {
		...getChronobladeTimingOptions(document),
		rapidRate: machineProfile.rapidRate,
		toolChangeSeconds: machineProfile.toolChangeSeconds,
		extraStationSeconds: machineProfile.extraStationSeconds,
		customEventTimes: machineProfile.customTimes
	};
}

module.exports = { makePlaybackSteps };
