// Role: own KAIJU Warpaint configuration reads. Keep stripe drawing in index.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");

function areToolDecorationsEnabled(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.syntax", document && document.uri);

	return config.get("toolDecorations.enabled", getSettingDefault("kaijuNC.syntax.toolDecorations.enabled"));
}

module.exports = {
	areToolDecorationsEnabled
};
