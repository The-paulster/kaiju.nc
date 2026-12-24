// Role: format numeric values for human-facing KAIJU UI. Keep calculation and
// machine-state math in the owning meta engines; this file only formats display text.

const vscode = require("vscode");
const { getSettingDefault } = require("./MetaSettingDefaults");

// The one reader of the kaijuNC.display decimal-place settings.
function getHumanFormatOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.display", document && document.uri);
	const places = key => {
		const value = Number(config.get(key, getSettingDefault("kaijuNC.display." + key)));
		return Number.isFinite(value) ? Math.max(0, Math.min(9, value)) : 0;
	};
	return { minimumDecimalPlaces: places("minimumDecimalPlaces"), maximumDecimalPlaces: places("maximumDecimalPlaces") };
}

function formatHumanNumber(value, options = {}) {
	if (!Number.isFinite(value)) {
		return "unknown";
	}

	const minimumDecimalPlaces = clampInteger(options.minimumDecimalPlaces, 0, 9, 3);
	const maximumDecimalPlaces = Math.max(
		minimumDecimalPlaces,
		clampInteger(options.maximumDecimalPlaces, 0, 9, minimumDecimalPlaces)
	);
	// What rounds to zero has no sign.
	const roundedText = value.toFixed(maximumDecimalPlaces).replace(/^-(?=[0.]+$)/, "");

	if (maximumDecimalPlaces === minimumDecimalPlaces) {
		if (minimumDecimalPlaces === 0) {
			return `${roundedText}.`;
		}

		return roundedText;
	}

	const [whole, decimal = ""] = roundedText.split(".");
	const trimmedDecimal = decimal.replace(/0+$/, "");
	const paddedDecimal = trimmedDecimal.padEnd(minimumDecimalPlaces, "0");

	if (minimumDecimalPlaces === 0 && !paddedDecimal) {
		return `${whole}.`;
	}

	return paddedDecimal ? `${whole}.${paddedDecimal}` : whole;
}

function formatHumanPosition(position, options = {}) {
	return ["x", "y", "z", "c"]
		.filter(axis => Number.isFinite(position[axis]))
		.map(axis => `${axis.toUpperCase()}${formatHumanNumber(position[axis], options)}`)
		.join(" ");
}

function formatSignedHumanNumber(value, options = {}) {
	if (!Number.isFinite(value)) {
		return "unknown";
	}

	const formatted = formatHumanNumber(value, options);
	return value > 0 ? `+${formatted}` : formatted;
}

function formatHumanTime(seconds) {
	if (!Number.isFinite(seconds)) {
		return "unknown";
	}

	// Rounded before the minutes are split off: never 60.0 s.
	if (Number(seconds.toFixed(2)) < 60) {
		return `${seconds.toFixed(2)} s`;
	}

	const tenths = Math.round(seconds * 10);

	return `${Math.floor(tenths / 600)} min ${(tenths % 600 / 10).toFixed(1)} s`;
}

function clampInteger(value, min, max, fallback) {
	const number = Number(value);

	if (!Number.isFinite(number)) {
		return fallback;
	}

	return Math.max(min, Math.min(max, Math.trunc(number)));
}

module.exports = {
	getHumanFormatOptions,
	formatHumanNumber,
	formatHumanPosition,
	formatHumanTime,
	formatSignedHumanNumber
};
