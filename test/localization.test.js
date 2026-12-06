// The translation files themselves: the built bundle is current, every
// translation answers an English string the extension really shows, and the
// parts a translator must not change (placeholders, `code`, links, G-code)
// survive in every translation. The English guard (english-baseline.test.js)
// and the Japanese run (japanese.test.js) cover the extension's behaviour.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { localizeWebviewHtml } = require("../src/MetaWebviewLocalization");
const { buildBundle, render, bundlePath } = require("../l10n/build");
const { l10nCalls } = require("./l10n-sources");

const root = path.join(__dirname, "..");
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const messageOf = entry => typeof entry === "string" ? entry : entry.message;

// What a translator keeps exactly as it is.
function untouchable(text) {
	return [
		...[...text.matchAll(/\{[^}]+\}/g)].map(match => match[0]),
		...[...text.matchAll(/`[^`]+`/g)].map(match => match[0]),
		...[...text.matchAll(/\]\(([^)]+)\)/g)].map(match => `(${match[1]})`),
		...[...text.matchAll(/\$\([a-z-]+\)/g)].map(match => match[0])
	].sort();
}

const fragmentsDirectory = path.join(root, "l10n", "ja");
const runtime = fs.existsSync(bundlePath) ? readJson("l10n/bundle.l10n.ja.json") : {};
const manifestEnglish = readJson("package.nls.json");
const manifestJapanese = fs.existsSync(path.join(root, "package.nls.ja.json")) ? readJson("package.nls.ja.json") : {};

test("the Japanese runtime bundle is built from the current fragments", () => {
	assert.equal(fs.readFileSync(bundlePath, "utf8"), render(buildBundle()), "run npm run l10n:build");
});

test("every manifest translation has an English key, and nothing else", () => {
	assert.deepEqual(Object.keys(manifestJapanese).filter(key => !Object.hasOwn(manifestEnglish, key)), []);
	const manifest = fs.readFileSync(path.join(root, "package.json"), "utf8");
	assert.deepEqual(Object.keys(manifestEnglish).filter(key => !manifest.includes(`"%${key}%"`)), [], "every package.nls.json key is used");
	assert.deepEqual([...manifest.matchAll(/"%([^"%]+)%"/g)].map(match => match[1]).filter(key => !Object.hasOwn(manifestEnglish, key)), [], "every %key% has English");
});

test("translations keep placeholders, `code`, link targets and icons exactly", () => {
	const problems = [];
	for (const [english, japanese] of Object.entries(runtime)) {
		if (!messageOf(japanese).trim()) problems.push(`empty: ${english}`);
		else if (JSON.stringify(untouchable(english)) !== JSON.stringify(untouchable(messageOf(japanese)))) problems.push(`${english} -> ${messageOf(japanese)}`);
	}
	for (const [key, japanese] of Object.entries(manifestJapanese)) {
		const english = messageOf(manifestEnglish[key] ?? "");
		if (!messageOf(japanese).trim()) problems.push(`empty: ${key}`);
		else if (JSON.stringify(untouchable(english)) !== JSON.stringify(untouchable(messageOf(japanese)))) problems.push(`${key}: ${english} -> ${messageOf(japanese)}`);
	}
	assert.deepEqual(problems, []);
});

test("translation fragments are plain JSON objects of strings", () => {
	for (const name of fs.readdirSync(fragmentsDirectory).filter(file => file.endsWith(".json"))) {
		const fragment = JSON.parse(fs.readFileSync(path.join(fragmentsDirectory, name), "utf8"));
		assert.equal(Object.prototype.toString.call(fragment), "[object Object]", name);
		for (const [key, value] of Object.entries(fragment)) assert.equal(typeof value, "string", `${name}: ${key}`);
	}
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

// Coverage: new text has to arrive with its Japanese.
test("every manifest string has a Japanese translation", () => {
	assert.deepEqual(Object.keys(manifestEnglish).filter(key => !Object.hasOwn(manifestJapanese, key)), [],
		"add these keys to package.nls.ja.json");
});

test("every vscode.l10n.t string has a Japanese translation", () => {
	const missing = [...l10nCalls()].filter(([english]) => !Object.hasOwn(runtime, english)).map(([english, file]) => `${file}: ${english}`);
	assert.deepEqual(missing, [], "add these to the owner's l10n/ja fragment, then npm run l10n:build");
});
