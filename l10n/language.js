// Starts a language, or brings one up to date: `npm run l10n:language -- de`.
// Every string of KAIJU.NC the language doesn't have yet is added to its folder with an
// empty translation, and translations of text KAIJU.NC no longer has are taken out.
// Fill in the empty ones, then run `npm run l10n:build`. Uses VS Code's language codes:
// de, es, fr, it, ko, pl, pt-br, ru, tr, zh-cn, zh-tw, ...
const fs = require("node:fs");
const path = require("node:path");
const { collectStrings, getOwner, readText, root } = require("./strings");

function updateLanguage(language) {
	const directory = path.join(__dirname, language);
	fs.mkdirSync(directory, { recursive: true });
	const wanted = new Map([["manifest", Object.keys(JSON.parse(readText(path.join(root, "package.nls.json"))))]]);
	for (const [english, file] of collectStrings()) {
		const owner = getOwner(file);
		if (!wanted.has(owner)) wanted.set(owner, []);
		wanted.get(owner).push(english);
	}
	const known = new Map(), manifest = new Map();
	for (const file of fs.readdirSync(directory).filter(name => name.endsWith(".json"))) {
		for (const entry of Object.entries(JSON.parse(readText(path.join(directory, file))))) (file === "manifest.json" ? manifest : known).set(...entry);
		fs.unlinkSync(path.join(directory, file));
	}
	let empty = 0;
	for (const [owner, strings] of wanted) {
		const translations = owner === "manifest" ? manifest : known;
		const filled = Object.fromEntries(strings.map(english => [english, translations.get(english) || ""]));
		empty += Object.values(filled).filter(translation => !translation).length;
		fs.writeFileSync(path.join(directory, `${owner}.json`), `${JSON.stringify(filled, null, "\t")}\n`);
	}
	return empty;
}

if (require.main === module) {
	const language = process.argv[2];
	if (!/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(language || "")) {
		console.error("Usage: npm run l10n:language -- <VS Code language code, such as de or pt-br>");
		process.exitCode = 2;
	} else console.log(`l10n/${language}: ${updateLanguage(language)} strings to translate. Then: npm run l10n:build`);
}

module.exports = { updateLanguage };
