// Role: toolpath, axis and syntax colours shared by KAIJU's views.
const packageJson = require("../package.json");

function getSyntaxColors(customizations) {
	const defaults = packageJson.contributes.configurationDefaults["editor.tokenColorCustomizations"];
	const byScope = new Map();
	for (const rules of [defaults, customizations]) {
		for (const rule of rules && Array.isArray(rules.textMateRules) ? rules.textMateRules : []) {
			const color = toHexColor(rule?.settings?.foreground);
			if (!color) continue;
			for (const scope of [].concat(rule.scope || []).flatMap(text => String(text).split(","))) {
				byScope.set(scope.trim(), color);
			}
		}
	}
	return byScope;
}

// Settings also allow #rgb and an alpha channel.
function toHexColor(text) {
	const match = /^#(?:([0-9a-f]{3})[0-9a-f]?|([0-9a-f]{6})(?:[0-9a-f]{2})?)$/i.exec(text || "");
	if (!match) return undefined;
	return `#${match[2] || match[1].replace(/./g, "$&$&")}`.toLowerCase();
}

// Shift the colour towards the text end of the theme as far as it needs to
// reach 4.5:1 contrast, keeping its hue.
function makeReadable(color, background) {
	const target = getLuminance(background) > 0.5 ? [0, 0, 0] : [255, 255, 255];
	const from = parseColor(color);
	for (let amount = 0; amount <= 1; amount += 0.05) {
		const mixed = formatColor(from.map((channel, index) => channel + (target[index] - channel) * amount));
		if (getContrast(mixed, background) >= 4.5) return mixed;
	}
	return formatColor(target);
}

function getContrast(first, second) {
	const [dark, light] = [getLuminance(first), getLuminance(second)].sort((a, b) => a - b);
	return (light + 0.05) / (dark + 0.05);
}

function getLuminance(color) {
	const [red, green, blue] = parseColor(color).map(channel => {
		const value = channel / 255;
		return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function parseColor(color) {
	return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
}

function formatColor(channels) {
	return `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

module.exports = {
	RAPID_COLOR: "#ff8800",
	CUT_COLOR: "#ffd500",
	CYCLE_COLOR: "#4fc3ff",
	AXIS_COLORS: { x: "#D65D5D", y: "#6A9955", z: "#4A90E2" },
	getSyntaxColors,
	getContrast,
	makeReadable
};
