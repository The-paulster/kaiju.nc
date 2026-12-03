// Role: the one source of KAIJU setting defaults. package.json declares them for
// VS Code; code that needs a fallback reads the same value here.
const { contributes } = require("../package.json");

const defaults = new Map([].concat(contributes.configuration)
	.flatMap(section => Object.entries(section.properties || {}))
	.map(([key, schema]) => [key, schema.default]));

function getSettingDefault(key) {
	if (!defaults.has(key)) throw new Error(`${key} is not a KAIJU setting.`);
	return structuredClone(defaults.get(key));
}

module.exports = {
	getSettingDefault
};
