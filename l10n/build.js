// Builds l10n/bundle.l10n.ja.json, the runtime Japanese bundle VS Code loads,
// from the per-owner fragments in l10n/ja/*.json (one per feature, so feature
// translations can be written side by side without touching one shared file).
// Keys are the exact English text; values the Japanese. Two fragments that
// translate the same English differently are an error: one word, one
// translation. Run with `npm run l10n:build`; the Japanese test checks the
// bundle is current.
const fs = require("node:fs");
const path = require("node:path");

const fragmentsDirectory = path.join(__dirname, "ja");
const bundlePath = path.join(__dirname, "bundle.l10n.ja.json");

function buildBundle() {
	const bundle = {}, from = {}, conflicts = [];
	for (const name of fs.readdirSync(fragmentsDirectory).filter(file => file.endsWith(".json")).sort()) {
		const fragment = JSON.parse(fs.readFileSync(path.join(fragmentsDirectory, name), "utf8"));
		for (const [english, japanese] of Object.entries(fragment)) {
			if (english.startsWith("//")) continue;
			if (Object.hasOwn(bundle, english) && bundle[english] !== japanese) conflicts.push(`"${english}": ${from[english]} says "${bundle[english]}", ${name} says "${japanese}"`);
			else { bundle[english] = japanese; from[english] = name; }
		}
	}
	if (conflicts.length) throw new Error(`Conflicting translations:\n${conflicts.join("\n")}`);
	return Object.fromEntries(Object.keys(bundle).sort().map(key => [key, bundle[key]]));
}

const render = bundle => `${JSON.stringify(bundle, null, "\t")}\n`;

if (require.main === module) {
	const bundle = buildBundle();
	fs.writeFileSync(bundlePath, render(bundle));
	console.log(`l10n/bundle.l10n.ja.json: ${Object.keys(bundle).length} strings`);
}

module.exports = { buildBundle, render, bundlePath };
