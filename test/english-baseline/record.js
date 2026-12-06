// The English baseline: what KAIJU.NC shows an English user, recorded once.
//
//   node test/english-baseline/record.js --dump <folder>
//       Writes every captured surface as a text file, for reading or diffing.
//       Run it on the recorded commit and on your change, then diff the two
//       folders to see exactly which English text moved.
//
//   node test/english-baseline/record.js --dump <folder> --language ja
//       The same surfaces as a Japanese user sees them (built bundle and
//       package.nls.ja.json loaded), for reading a translation in place.
//
//   node test/english-baseline/record.js --untranslated
//       Rewrites untranslated-ja.json: the English phrases still on screen in
//       Japanese. A person reviews the diff: each new phrase should be
//       translated instead unless it truly must stay English.
//
//   node test/english-baseline/record.js --write
//       Re-records baseline.json from the current tree. Only a person decides
//       to do this, and only for a deliberate English wording change. Never run
//       it to make the English guard pass after a translation change: a
//       translation must leave every English character where it was.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execSync } = require("node:child_process");

const baselinePath = path.join(__dirname, "baseline.json");
const hash = text => crypto.createHash("sha256").update(text).digest("hex");

const fileNameFor = surface => surface.replace(/[^A-Za-z0-9._-]+/g, "__") + ".txt";

async function main([mode, folder, ...rest]) {
	const language = mode === "--untranslated" ? "ja" : rest[0] === "--language" ? rest[1] : undefined;
	if (language && mode !== "--dump" && mode !== "--untranslated") throw new Error("--language is only for --dump");
	if (language) {
		const bundlePath = path.join(__dirname, "..", "..", "l10n", `bundle.l10n.${language}.json`);
		require("../helpers").useLanguage(language, JSON.parse(fs.readFileSync(bundlePath, "utf8")));
	}
	const { capture } = require("./capture");
	const surfaces = await capture();
	if (mode === "--dump" && folder) {
		fs.mkdirSync(folder, { recursive: true });
		for (const [name, text] of Object.entries(surfaces)) fs.writeFileSync(path.join(folder, fileNameFor(name)), text);
		console.log(`Wrote ${Object.keys(surfaces).length} surfaces to ${folder}`);
		return;
	}
	if (mode === "--untranslated") {
		const { englishPhrases } = require("./phrases");
		const phrases = englishPhrases(surfaces);
		fs.writeFileSync(path.join(__dirname, "untranslated-ja.json"), `${JSON.stringify({
			note: "English phrases still shown with VS Code in Japanese, reviewed by a person. test/japanese.test.js fails on any phrase not listed here. Prefer translating over adding. Rewrite with: node test/english-baseline/record.js --untranslated",
			phrases
		}, null, "\t")}\n`);
		console.log(`untranslated-ja.json: ${phrases.length} phrases`);
		return;
	}
	if (mode === "--write") {
		const commit = execSync("git rev-parse --short HEAD", { cwd: __dirname }).toString().trim();
		const dirty = execSync("git status --porcelain -- src package.json package.nls.json codex", { cwd: __dirname }).toString().trim();
		const baseline = {
			note: "Hashes of every English text KAIJU.NC shows, from test/english-baseline/capture.js. Re-record only for a deliberate English wording change (see record.js).",
			recordedFrom: dirty ? `${commit} with uncommitted changes` : commit,
			surfaces: Object.fromEntries(Object.entries(surfaces).sort(([a], [b]) => a.localeCompare(b)).map(([name, text]) => [name, { sha256: hash(text), length: text.length }]))
		};
		fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, "\t")}\n`);
		console.log(`Recorded ${Object.keys(surfaces).length} English surfaces from ${baseline.recordedFrom}.`);
		return;
	}
	console.error("Usage: record.js --dump <folder> | --write");
	process.exitCode = 2;
}

if (require.main === module) main(process.argv.slice(2)).then(() => process.exit(), error => { console.error(error); process.exit(1); });

module.exports = { baselinePath, hash, fileNameFor };
