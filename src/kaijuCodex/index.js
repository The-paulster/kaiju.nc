// Role: open packaged, user-facing KAIJU Codex Markdown in VS Code's preview.
const vscode = require("vscode");

const { getCannedCycle, getCannedCycles } = require("../MetaCannedCycles");

// A cycle ID is cycle.<mode>.<family>.<name>; its page lives at
// canned-cycles/<mode>/<family>/<name>.md, so two controls' variants with the
// same name (a FANUC and a Haas peck drilling) never share a page.
// A cycle made of files is cycle.<name>, and its name ends with the maker.
function getCycleCodexPage(id) {
	const card = /^cycle\.([a-z0-9_]+_([a-z0-9]+))$/.exec(id);
	if (card) return `canned-cycles/${getCannedCycle(id)?.mode || "mill"}/${card[2]}/${card[1]}.md`;
	const [, mode, family, name] = String(id).split(".");
	return `canned-cycles/${mode}/${family}/${name}.md`;
}

const TOPICS = Object.freeze({
	cannedCycles: "canned-cycles/README.md",
	...Object.fromEntries(getCannedCycles().map(cycle => [cycle.id, getCycleCodexPage(cycle.id)])),
	alerts: "alerts.md",
	alias: "alias.md",
	chronoblade: "chronoblade.md",
	coil: "coil.md",
	conditionals: "conditionals.md",
	decomposition: "decomposition.md",
	machineMode: "machine-mode.md",
	macroHunter: "macro-hunter.md",
	millTurn: "mill-turn.md",
	nMap: "n-map.md",
	quickToggles: "quick-toggles.md",
	reconstructor: "reconstructor.md",
	rangefinder: "rangefinder.md",
	safety: "safety.md",
	sense: "sense.md",
	subprograms: "subprograms.md",
	syntax: "syntax.md",
	vision: "vision.md"
});

function registerKaijuCodex(context) {
	context.subscriptions.push(vscode.commands.registerCommand("kaijuNC.codex", async (topic) => {
		const fileName = TOPICS[topic] || "README.md";
		const documentUri = vscode.Uri.joinPath(context.extensionUri, "codex", fileName);
		try {
			await vscode.workspace.openTextDocument(documentUri);
			await vscode.commands.executeCommand("markdown.showPreviewToSide", documentUri);
		} catch (error) {
			vscode.window.showErrorMessage(vscode.l10n.t("KAIJU Codex could not open {0}.", fileName));
		}
	}));
}

module.exports = { registerKaijuCodex, getCycleCodexPage, CODEX_TOPICS: TOPICS };
