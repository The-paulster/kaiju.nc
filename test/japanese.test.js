// KAIJU.NC with VS Code's display language set to Japanese: the built bundle
// and package.nls.ja.json loaded, every surface the English guard captures run
// again. Nothing may break, every page script must still compile, and text that
// becomes G-code or a file (Decomposition output, the Codex pages) must stay
// exactly the English bytes: a controller may reject Japanese in a program.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { useLanguage } = require("./helpers");

const root = path.join(__dirname, "..");
useLanguage("ja", JSON.parse(fs.readFileSync(path.join(root, "l10n", "bundle.l10n.ja.json"), "utf8")));

// Every display string a webview page hands the overlay, as it renders.
const overlay = require("../src/MetaWebviewLocalization");
const listed = new Set();
const localize = overlay.localizeWebviewHtml;
overlay.localizeWebviewHtml = (html, strings, bundle) => {
	for (const english of strings || []) listed.add(english);
	return localize(html, strings, bundle);
};

const { capture } = require("./english-baseline/capture");
const { baselinePath, hash } = require("./english-baseline/record");
const { englishPhrases } = require("./english-baseline/phrases");
const untranslatedPath = path.join(__dirname, "english-baseline", "untranslated-ja.json");
const bundle = JSON.parse(fs.readFileSync(path.join(root, "l10n", "bundle.l10n.ja.json"), "utf8"));
let surfaces;
test.before(async () => { surfaces = await capture(); }, { timeout: 120000 });

const NEVER_TRANSLATED = /\/decomposition$|^codex\//;

test("in Japanese, every surface still renders, and program text stays English", () => {
	const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
	const problems = [];
	for (const [name, text] of Object.entries(surfaces)) {
		if (/^threw: /m.test(text)) problems.push(`${name}: ${text.match(/^threw: .*$/m)[0]}`);
		for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
			if (/application\/json/.test(match[1])) {
				try { JSON.parse(match[2]); } catch (error) { problems.push(`${name}: JSON data no longer parses: ${error.message}`); }
				continue;
			}
			try { new vm.Script(match[2]); } catch (error) { problems.push(`${name}: page script no longer compiles: ${error.message}`); }
		}
		if (NEVER_TRANSLATED.test(name) && baseline.surfaces[name] && hash(text) !== baseline.surfaces[name].sha256) problems.push(`${name}: must stay English`);
	}
	assert.deepEqual(problems, []);
});

test("every display string a webview page lists has a Japanese translation", () => {
	assert.ok(listed.size > 0, "translated pages pass their strings through the overlay");
	assert.deepEqual([...listed].filter(english => !Object.hasOwn(bundle, english)).sort(), [],
		"add these to the page's l10n/ja fragment, then npm run l10n:build");
});

// The ratchet. Any English still on screen in Japanese is either translated or
// on the reviewed list in untranslated-ja.json (today: text from Meta modules,
// text page scripts assemble, machine and profile names). New English fails
// here until it is translated or a person adds it to the list on purpose; a
// phrase that has since been translated must come off the list.
test("in Japanese, no English appears beyond the reviewed untranslated list", () => {
	const reviewed = new Set(JSON.parse(fs.readFileSync(untranslatedPath, "utf8")).phrases);
	const shown = englishPhrases(surfaces);
	const fresh = shown.filter(phrase => !reviewed.has(phrase));
	const gone = [...reviewed].filter(phrase => !shown.includes(phrase));
	assert.deepEqual(fresh, [], "New English in Japanese: translate it (vscode.l10n.t or the page's overlay list, plus the l10n/ja fragment), or if it must stay English, add it with: node test/english-baseline/record.js --untranslated");
	assert.deepEqual(gone, [], "Translated now, so take these off test/english-baseline/untranslated-ja.json (record.js --untranslated rewrites it)");
});

// No stale translations: every bundle key is the English of an l10n.t call or
// a string a page listed for the overlay.
test("every runtime translation answers an English string the extension shows", () => {
	const { l10nCalls } = require("./l10n-sources");
	const known = new Set([...l10nCalls().keys(), ...listed]);
	assert.deepEqual(Object.keys(bundle).filter(english => !known.has(english)), [],
		"remove these from their l10n/ja fragment: no l10n.t call or page list uses them now");
});
