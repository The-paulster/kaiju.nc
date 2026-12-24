// Every English string KAIJU.NC asks to have translated, with the file it is in:
//   - vscode.l10n.t("...") in a feature
//   - metaText("...") in a Meta module, including names made from data (canned cycles)
//   - the display strings and sentences a webview page lists for the overlay
// The manifest's strings are package.nls.json. Used by the build, by
// `npm run l10n:language`, and by the tests. Not shipped.
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const readText = file => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

function sourceFiles(directory = path.join(root, "src")) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
		entry.isDirectory() ? sourceFiles(path.join(directory, entry.name)) : entry.name.endsWith(".js") ? [path.join(directory, entry.name)] : []);
}

const parseLiteral = literal => literal[0] === "\"" ? JSON.parse(literal) : JSON.parse(`"${literal.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, "\\\"")}"`);

function findCalls(pattern) {
	const calls = new Map();
	for (const file of sourceFiles()) {
		for (const match of readText(file).matchAll(pattern)) {
			const english = parseLiteral(match[1]);
			if (!calls.has(english)) calls.set(english, path.relative(root, file));
		}
	}
	return calls;
}

const l10nCalls = () => findCalls(/\bl10n\.t\(\s*(?:\{\s*message:\s*)?("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g);
const metaTextCalls = () => findCalls(/\bmetaText\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g);

// The lists named ..._STRINGS that a page module hands localizeWebviewHtml.
function pageStrings() {
	const listed = new Map();
	for (const file of sourceFiles()) {
		for (const match of readText(file).matchAll(/STRINGS = Object\.freeze\((\[\n[\s\S]*?\n\])\);/g)) {
			for (const english of new Function("sentence", `return ${match[1]};`)(text => text)) {
				if (!listed.has(english)) listed.set(english, path.relative(root, file));
			}
		}
	}
	return listed;
}

function metaTemplates() {
	require("../test/helpers");
	for (const name of ["MetaCannedCycles", "MetaGCodeDialect", "MetaMachineMode"]) require(`../src/${name}`);
	return new Map(require("../src/MetaText").getMetaTemplates().map(english => [english, path.join("src", "Meta")]));
}

const collectStrings = () => new Map([...metaTemplates(), ...pageStrings(), ...metaTextCalls(), ...l10nCalls()]);

// The file of a language's folder a string belongs in: "src/kaijuNMap/page.js" is "n-map".
function getOwner(file) {
	const feature = /^src[\\/]kaiju(\w+)[\\/]/.exec(file);
	return feature ? feature[1].replace(/(?!^)([A-Z])/g, "-$1").toLowerCase() : "meta";
}

// The manifest's texts: { "command.sense.toggle": "..." }.
const readManifestEnglish = () => JSON.parse(readText(path.join(root, "package.nls.json")));

// The languages with a folder here, such as ["ja"].
const getLanguages = () => fs.readdirSync(__dirname, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();

module.exports = { collectStrings, getLanguages, getOwner, l10nCalls, metaTextCalls, pageStrings, readManifestEnglish, readText, root, sourceFiles };
