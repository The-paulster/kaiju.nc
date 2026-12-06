// What src asks to be translated, read from the source: the English of every
// vscode.l10n.t call. Shared by the localization and Japanese tests.
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function sourceFiles(directory = path.join(root, "src")) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
		entry.isDirectory() ? sourceFiles(path.join(directory, entry.name)) : entry.name.endsWith(".js") ? [path.join(directory, entry.name)] : []);
}

// The English of every vscode.l10n.t call in src, with the file it is in.
function l10nCalls() {
	const calls = new Map();
	for (const file of sourceFiles()) {
		const source = fs.readFileSync(file, "utf8");
		for (const match of source.matchAll(/\bl10n\.t\(\s*(?:\{\s*message:\s*)?("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g)) {
			const literal = match[1];
			const english = literal[0] === "\"" ? JSON.parse(literal) : JSON.parse(`"${literal.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, "\\\"")}"`);
			if (!calls.has(english)) calls.set(english, path.relative(root, file));
		}
	}
	return calls;
}

module.exports = { l10nCalls, sourceFiles };
