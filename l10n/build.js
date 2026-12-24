// Builds what VS Code loads for each language from the language's folder here:
//   l10n/<language>/manifest.json   -> package.nls.<language>.json (menus, commands, settings)
//   l10n/<language>/<feature>.json  -> l10n/bundle.l10n.<language>.json (everything else)
// The keys are the exact English text. An empty translation isn't written, so its English
// shows. Two feature files that translate the same English differently are an error: one
// word, one translation.
// Run with `npm run l10n:build`; the tests check the built files are current.
const fs = require("node:fs");
const path = require("node:path");
const { getLanguages, readManifestEnglish, readText, root } = require("./strings");

const readJson = file => JSON.parse(readText(file));
const render = strings => `${JSON.stringify(strings, null, "\t")}\n`;

function readFragments(language) {
	const directory = path.join(__dirname, language);
	return fs.readdirSync(directory).filter(file => file.endsWith(".json")).sort().map(name => [name, readJson(path.join(directory, name))]);
}

function buildLanguage(language) {
	const bundle = {}, from = {}, conflicts = [];
	let translatedManifest = {};
	for (const [name, fragment] of readFragments(language)) {
		if (name === "manifest.json") { translatedManifest = fragment; continue; }
		for (const [english, translation] of Object.entries(fragment)) {
			if (!translation) continue;
			if (Object.hasOwn(bundle, english) && bundle[english] !== translation) conflicts.push(`"${english}": ${from[english]} says "${bundle[english]}", ${name} says "${translation}"`);
			else { bundle[english] = translation; from[english] = name; }
		}
	}
	if (conflicts.length) throw new Error(`Conflicting translations (${language}):\n${conflicts.join("\n")}`);
	return {
		[path.join("l10n", `bundle.l10n.${language}.json`)]: render(Object.fromEntries(Object.keys(bundle).sort().map(key => [key, bundle[key]]))),
		[`package.nls.${language}.json`]: render(Object.fromEntries(Object.entries(readManifestEnglish()).filter(([, english]) => translatedManifest[english]).map(([key, english]) => [key, translatedManifest[english]])))
	};
}

if (require.main === module) {
	for (const language of getLanguages()) {
		for (const [file, text] of Object.entries(buildLanguage(language))) {
			fs.writeFileSync(path.join(root, file), text);
			console.log(`${file}: ${Object.keys(JSON.parse(text)).length} strings`);
		}
	}
}

module.exports = { buildLanguage, readFragments };
