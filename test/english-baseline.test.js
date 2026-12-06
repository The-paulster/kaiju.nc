// The English guard. KAIJU.NC's Japanese translation is an overlay: with VS
// Code in English, every text the extension shows must be exactly what it was
// before translation began. This captures every surface (manifest, hovers,
// bottom bar, decorations, diagnostics, Decomposition output, every webview
// page, every command's messages and prompts, the sidebar views and the Codex)
// and compares each with the recorded baseline, character for character.
//
// A failure names the surfaces that moved and dumps their text. To see the
// change, dump the recorded commit too and diff the folders:
//   git stash -u && node test/english-baseline/record.js --dump /tmp/en-before && git stash pop
//   diff -r /tmp/en-before <the folder this test prints>
// See test/english-baseline/record.js before ever re-recording the baseline.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { capture } = require("./english-baseline/capture");
const { baselinePath, hash, fileNameFor } = require("./english-baseline/record");

test("with VS Code in English, every text KAIJU.NC shows is unchanged", { timeout: 120000 }, async () => {
	const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
	const surfaces = await capture();
	const recorded = Object.keys(baseline.surfaces);
	const missing = recorded.filter(name => !(name in surfaces));
	const added = Object.keys(surfaces).filter(name => !(name in baseline.surfaces));
	const changed = recorded.filter(name => name in surfaces && hash(surfaces[name]) !== baseline.surfaces[name].sha256);
	if (missing.length || added.length || changed.length) {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-english-"));
		for (const name of [...added, ...changed]) fs.writeFileSync(path.join(folder, fileNameFor(name)), surfaces[name]);
		assert.fail([
			`English text differs from the baseline recorded at ${baseline.recordedFrom}.`,
			changed.length ? `Changed: ${changed.join(", ")}` : "",
			missing.length ? `No longer shown: ${missing.join(", ")}` : "",
			added.length ? `New, not in the baseline: ${added.join(", ")}` : "",
			`Current text of changed and new surfaces: ${folder}`
		].filter(Boolean).join("\n"));
	}
});

// vscode.l10n.t looks a message up by its exact English text, and the l10n
// export tool reads only literal strings, so the English must be written out
// at the call. A computed key would also hide English from this guard.
test("every l10n.t call passes its English as a literal", () => {
	const root = path.join(__dirname, "..", "src");
	const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
		entry.isDirectory() ? walk(path.join(directory, entry.name)) : entry.name.endsWith(".js") ? [path.join(directory, entry.name)] : []);
	const bad = [];
	for (const file of walk(root)) {
		const source = fs.readFileSync(file, "utf8");
		for (const match of source.matchAll(/\bl10n\.t\(\s*([^\s])/g)) {
			if (!["\"", "'", "{"].includes(match[1])) bad.push(`${path.relative(root, file)}:${source.slice(0, match.index).split("\n").length}`);
		}
	}
	assert.deepEqual(bad, []);
});
