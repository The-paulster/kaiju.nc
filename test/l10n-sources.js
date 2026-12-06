// What src asks to be translated, read from the source: the English of every
// vscode.l10n.t call. Shared by the localization and Japanese tests.
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function sourceFiles(directory = path.join(root, "src")) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
		entry.isDirectory() ? sourceFiles(path.join(directory, entry.name)) : entry.name.endsWith(".js") ? [path.join(directory, entry.name)] : []);
}

const parseLiteral = literal => literal[0] === "\"" ? JSON.parse(literal) : JSON.parse(`"${literal.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, "\\\"")}"`);

function findCalls(pattern) {
	const calls = new Map();
	for (const file of sourceFiles()) {
		const source = fs.readFileSync(file, "utf8");
		for (const match of source.matchAll(pattern)) {
			const english = parseLiteral(match[1]);
			if (!calls.has(english)) calls.set(english, path.relative(root, file));
		}
	}
	return calls;
}

// The English of every vscode.l10n.t call in src, with the file it is in.
function l10nCalls() {
	return findCalls(/\bl10n\.t\(\s*(?:\{\s*message:\s*)?("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g);
}

// The template of every metaText call in src written as a literal. Templates
// built from data (canned-cycle labels) are found at run time instead, with
// getMetaTemplates() from src/MetaText.js.
function metaTextCalls() {
	return findCalls(/\bmetaText\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g);
}

module.exports = { l10nCalls, metaTextCalls, sourceFiles };
