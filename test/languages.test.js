// KAIJU.NC in another language. Every screen is captured once in a made-up language that
// translates every string, so this covers all languages at once: nothing breaks, program
// text stays as it is, and text that isn't wrapped for translation shows as English. Each
// real language is then put on the same pages, to see that their scripts still run.
//
// A string a language hasn't translated is a warning, never a failure: it shows in English.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { useLanguage } = require("./helpers");
const { LETTER, getMadeUpBundle } = require("./l10n/made-up");
const { getLanguages, readText, root } = require("../l10n/strings");

useLanguage("made-up", getMadeUpBundle());

// Every page as it is before translation, with the strings it lists.
const overlay = require("../src/MetaWebviewLocalization");
const pages = [];
const localize = overlay.localizeWebviewHtml;
overlay.localizeWebviewHtml = (html, strings, bundle) => {
	pages.push({ html, strings });
	return localize(html, strings, bundle);
};

const { capture } = require("./l10n/capture");
const { englishPhrases } = require("./l10n/phrases");
const PRESETS = path.join(root, "src/MetaMachinePresets");
const listFile = "test/l10n/untranslated.json";
let surfaces;
test.before(async () => { surfaces = await capture({ quick: true }); }, { timeout: 120000 });

function findBrokenScripts(name, html) {
	const problems = [];
	for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
		try {
			if (/application\/json/.test(attributes)) JSON.parse(body);
			else new vm.Script(body);
		} catch (error) { problems.push(`${name}: ${error.message}`); }
	}
	return problems;
}

test("every screen still works when all of its text is translated", () => {
	const problems = Object.entries(surfaces).flatMap(([name, text]) => [
		...(/^threw: /m.test(text) ? [`${name}: ${text.match(/^threw: .*$/m)[0]}`] : []),
		...findBrokenScripts(name, text)
	]);
	assert.deepEqual(problems, []);
});

// A control may reject a program with other letters in it.
test("code KAIJU writes stays as it is in every language", () => {
	const written = Object.entries(surfaces).filter(([name]) => name.endsWith("/decomposition"));
	assert.ok(written.length > 0);
	assert.deepEqual(written.filter(([, text]) => text.includes(LETTER)).map(([name]) => name), []);
});

for (const language of getLanguages()) {
	test(`the pages' scripts still run in ${language}`, () => {
		const bundle = JSON.parse(readText(path.join(root, "l10n", `bundle.l10n.${language}.json`)));
		const seen = new Set();
		assert.deepEqual(pages.filter(({ html }) => !seen.has(html) && seen.add(html))
			.flatMap(({ html, strings }) => findBrokenScripts(strings[0].text || strings[0], localize(html, strings, bundle))), []);
	});
}

// A page's overlay replaces a listed word wherever it is a whole literal in the script, so
// a word the script also compares or uses as a key can't be listed.
test("no string a page lists is also a value its script works with", () => {
	const problems = new Set();
	for (const { html, strings } of pages) {
		const scripts = [...html.matchAll(/<script\b(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).join("\n");
		for (const text of strings.filter(item => typeof item === "string")) {
			for (const literal of [JSON.stringify(text), `'${text.replace(/'/g, "\\'")}'`]) {
				if ([`=== ${literal}`, `!== ${literal}`, `case ${literal}`, `[${literal}]`].some(use => scripts.includes(use))) problems.add(text);
			}
		}
	}
	assert.deepEqual([...problems], []);
});

test("English that no language can translate is on the reviewed list", () => {
	const reviewed = JSON.parse(readText(path.join(root, listFile))).phrases;
	// Machine presets are data: makers' names and what their manuals say. They stay English.
	const presets = fs.readdirSync(PRESETS).filter(file => file.endsWith(".json")).map(file => readText(path.join(PRESETS, file))).join("\n");
	const shown = englishPhrases(surfaces).filter(phrase => !presets.includes(phrase));
	assert.deepEqual(shown.filter(phrase => !reviewed.includes(phrase)), [],
		`New English that isn't wrapped for translation: use vscode.l10n.t, metaText or the page's list (documentation/localization.md). If it has to stay English, add it to ${listFile}`);
	assert.deepEqual(reviewed.filter(phrase => !shown.includes(phrase)), [], `Translatable or gone now: take these off ${listFile}`);
});
