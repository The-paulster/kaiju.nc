// Role: own KAIJU Alias configuration reads. Keep alias comment editing and
// alias parsing in index.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");

function getAliasOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.alias", document.uri);

	return {
		caseSensitive: config.get("caseSensitive", getSettingDefault("kaijuNC.alias.caseSensitive"))
	};
}

module.exports = {
	getAliasOptions
};
