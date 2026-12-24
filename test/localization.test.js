// The translations themselves, for every language with a folder in l10n/: the built files
// are current, every translation answers a string KAIJU.NC really shows, and the parts a
// translator must not change (placeholders, `code`, links, icons) survive. Also the
// rules of the two ways text is translated outside vscode.l10n.t: metaText and the pages'
// overlay. languages.test.js covers how the extension behaves in another language.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { localizeWebviewHtml, sentence, findUnusedStrings } = require("../src/MetaWebviewLocalization");
const { buildLanguage, readFragments } = require("../l10n/build");
const { collectStrings, getLanguages, readManifestEnglish, readText, root, sourceFiles } = require("../l10n/strings");
const { metaText, localizeMetaText } = require("../src/MetaText");

const manifestEnglish = readManifestEnglish();

// What a translator keeps exactly as it is.
function untouchable(text) {
	return [
		...[...text.matchAll(/\{[^}]+\}/g)].map(match => match[0]),
		...[...text.matchAll(/`[^`]+`/g)].map(match => match[0]),
		...[...text.matchAll(/\]\(([^)]+)\)/g)].map(match => `(${match[1]})`),
		...[...text.matchAll(/\$\([a-z-]+\)/g)].map(match => match[0])
	].sort().join(" ");
}

test("every package.nls.json key is used in package.json, and every %key% has its English", () => {
	const manifest = readText(path.join(root, "package.json"));
	const used = new Set([...manifest.matchAll(/"%([^"%]+)%"/g)].map(match => match[1]));
	assert.deepEqual(Object.keys(manifestEnglish).filter(key => !used.has(key)), []);
	assert.deepEqual([...used].filter(key => !Object.hasOwn(manifestEnglish, key)), []);
});

for (const language of getLanguages()) {
	test(`${language}: the built files are current`, () => {
		for (const [file, text] of Object.entries(buildLanguage(language))) assert.equal(readText(path.join(root, file)), text, `${file}: run npm run l10n:build`);
	});

	test(`${language}: every translation answers a string and keeps its placeholders, \`code\`, links and icons`, t => {
		const strings = new Set(collectStrings().keys()), manifest = new Set(Object.values(manifestEnglish));
		const missing = { manifest: new Set(manifest), others: new Set(strings) }, unknown = [], changed = [];
		for (const [name, fragment] of readFragments(language)) {
			const [wanted, waiting] = name === "manifest.json" ? [manifest, missing.manifest] : [strings, missing.others];
			for (const [key, translation] of Object.entries(fragment)) {
				assert.equal(typeof translation, "string", `${name}: ${key}`);
				if (!wanted.has(key)) { unknown.push(`${name}: ${key}`); continue; }
				if (!translation) continue;
				waiting.delete(key);
				if (untouchable(key) !== untouchable(translation)) changed.push(`${name}: ${key} -> ${translation}`);
			}
		}
		assert.deepEqual(changed, []);
		assert.deepEqual(unknown, [], `no longer in KAIJU.NC: npm run l10n:language -- ${language} takes them out`);
		const untranslated = [...missing.manifest, ...missing.others];
		if (untranslated.length) t.diagnostic(`${untranslated.length} strings show in English in ${language}: npm run l10n:language -- ${language} adds them to its files\n  ${untranslated.join("\n  ")}`);
	});
}

// vscode.l10n.t looks a message up by its exact English, so it is written out at the call.
test("every l10n.t call passes its English as a literal", () => {
	const bad = [];
	for (const file of sourceFiles()) {
		const source = fs.readFileSync(file, "utf8");
		for (const match of source.matchAll(/\bl10n\.t\(\s*([^\s])/g)) {
			if (!["\"", "'", "{"].includes(match[1])) bad.push(`${path.relative(root, file)}:${source.slice(0, match.index).split("\n").length}`);
		}
	}
	assert.deepEqual(bad, []);
});

test("the webview overlay leaves a page byte for byte alone in English", () => {
	const page = '<button title="Reset view">Reset</button><script nonce="n">const a = "Reset"; el.innerHTML = `<b>Reset</b>`;</script>';
	assert.equal(localizeWebviewHtml(page, ["Reset", "Reset view"], undefined), page);
	assert.equal(localizeWebviewHtml(page, ["Reset"], {}), page);
	assert.equal(localizeWebviewHtml(page, ["Reset"], { Reset: "Reset" }), page);
});

test("the webview overlay translates only whole display strings", () => {
	const bundle = { Reset: "リセット", "Reset view": "表示をリセット", Mill: "ミル", "It's <b>": "それは<b>" };
	const page = [
		'<button title="Reset view" data-mode="Reset">Reset</button>',
		"<span>\n  Reset\n</span><span>Reset all</span>",
		'<script type="application/json" id="data">{"label":"Reset"}</script>',
		'<script nonce="n">const a = "Reset", b = \'Reset\', c = "Reset all", d = "Re\\"set"; el.innerHTML = `<i>Reset</i>`; if (mode === "Mill") {}</script>'
	].join("");
	const out = localizeWebviewHtml(page, ["Reset", "Reset view"], bundle);
	assert.equal(out, [
		'<button title="表示をリセット" data-mode="Reset">リセット</button>',
		"<span>\n  リセット\n</span><span>Reset all</span>",
		'<script type="application/json" id="data">{"label":"Reset"}</script>',
		'<script nonce="n">const a = "リセット", b = \'リセット\', c = "Reset all", d = "Re\\"set"; el.innerHTML = `<i>リセット</i>`; if (mode === "Mill") {}</script>'
	].join(""), "unlisted strings, data attributes, JSON data and partial matches stay");
	assert.equal(localizeWebviewHtml("<p>It&#39;s</p>", ["It's <b>"], bundle), "<p>It&#39;s</p>");
	assert.equal(localizeWebviewHtml('<script>x = "It\'s"; y = \'It\\\'s\'</script>', ["It's"], { "It's": "それは'" }),
		'<script>x = "それは\'"; y = \'It\\\'s\'</script>', "a quote is escaped for its literal; a literal written with escapes is left alone");
});

test("the webview overlay translates a sentence the script builds from pieces, in any order", () => {
	const page = '<script>a = "No moves on " + lines.name + " in this report."; b = \'<b>Pinned to L\' + (line + 1) + \'</b>\'; c = "Entered " + count + " times: " + each;</script>';
	const strings = [sentence("No moves on {0} in this report.", "lines.name"), sentence("Pinned to L{0}", "(line + 1)"), sentence("Entered {0} times: {1}", "count", "each")];
	assert.deepEqual(findUnusedStrings(page, strings), []);
	assert.deepEqual(findUnusedStrings(page, ["Gone", sentence("Gone {0}", "x")]), ["Gone", "Gone {0}"]);
	assert.equal(localizeWebviewHtml(page, strings, undefined), page);
	const out = localizeWebviewHtml(page, strings, { "No moves on {0} in this report.": "「{0}」なし", "Pinned to L{0}": "L{0} に'固定' <中>", "Entered {0} times: {1}": "{1}{0}" });
	const run = new Function("lines", "line", "count", "each", `let a, b, c; ${out.replace(/<\/?script>/g, "")} return [a, b, c];`);
	assert.deepEqual(run({ name: "N10" }, 4, 2, 3), ["「N10」なし", "<b>L5 に'固定' &lt;中&gt;</b>", "32"], "numbers side by side aren't added up");
});

test("metaText returns the English unchanged, and localizeMetaText translates it where it is shown", () => {
	const reason = metaText("Probe {0} isn't calibrated", "P1");
	const sentence = metaText("Couldn't probe {0}: {1}. Check it.", "#100", reason);
	assert.equal(sentence, "Couldn't probe #100: Probe P1 isn't calibrated. Check it.");
	assert.equal(localizeMetaText(sentence, undefined), sentence, "no bundle: VS Code in English");
	const bundle = { "Probe {0} isn't calibrated": "プローブ {0} は未校正", "Couldn't probe {0}: {1}. Check it.": "{0} を測定できません（{1}）。確認してください。" };
	assert.equal(localizeMetaText(sentence, bundle), "#100 を測定できません（プローブ P1 は未校正）。確認してください。", "values that are Meta text are translated too");
	assert.equal(localizeMetaText("Text no template made.", bundle), "Text no template made.");
	assert.equal(localizeMetaText("Lathe 3: Probe P1 isn't calibrated", bundle), "Lathe 3: プローブ P1 は未校正", "a reason that starts with whose it is");
	assert.equal(localizeMetaText(metaText("Untranslated {0} here", "X"), bundle), "Untranslated X here", "a template without a translation stays English");
});
