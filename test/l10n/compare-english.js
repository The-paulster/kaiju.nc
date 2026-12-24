// Compares what an English user reads now with what they read at another commit, character
// for character, on every screen, page, hover, message and setting capture.js records:
//
//   npm run l10n:compare-english -- main
//       Lists each screen that differs, with its first difference. Exits with 1 if any does.
//   npm run l10n:compare-english -- main --keep <folder>
//       Also writes both versions of every screen that differs there, for a diff tool.
//
// Use it when translation work touches a feature: wrapping text must change nothing in
// English. The commit's own code runs in a temporary folder with this capture.js.
const { execFile, execFileSync } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const HARNESS = ["test/l10n/capture.js", "test/helpers.js", "test/fake-vscode-host.js"];

function exportCommit(commit, folder) {
	execFileSync("git", ["archive", "--output", path.join(folder, "commit.tar"), commit, "--", "src", "test", "codex", "examples", "package.json"], { cwd: root });
	execFileSync("tar", ["-xf", "commit.tar"], { cwd: folder });
	// From after the texts moved there.
	for (const file of execFileSync("git", ["ls-tree", "--name-only", commit, "package.nls.json"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean)) {
		fs.writeFileSync(path.join(folder, file), execFileSync("git", ["show", `${commit}:${file}`], { cwd: root }));
	}
	for (const file of HARNESS) {
		fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
		fs.copyFileSync(path.join(root, file), path.join(folder, file));
	}
}

async function captureIn(folder, output) {
	await promisify(execFile)(process.execPath, [path.join(folder, "test/l10n/capture.js"), output], { cwd: folder, maxBuffer: 1 << 28 });
	return JSON.parse(fs.readFileSync(output, "utf8"));
}

function describeDifference(before, after) {
	if (before === undefined) return "new";
	if (after === undefined) return "gone";
	let start = 0;
	while (before[start] === after[start]) start++;
	const excerpt = text => JSON.stringify(text.slice(Math.max(0, start - 40), start + 80));
	return `\n    was ${excerpt(before)}\n    now ${excerpt(after)}`;
}

async function main([commit, option, keep]) {
	if (!commit || option && (option !== "--keep" || !keep)) {
		console.error("Usage: npm run l10n:compare-english -- <commit> [--keep <folder>]");
		return 2;
	}
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kaiju-english-"));
	try {
		exportCommit(commit, folder);
		const [before, after] = await Promise.all([captureIn(folder, path.join(folder, "before.json")), captureIn(root, path.join(folder, "after.json"))]);
		const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
		const different = names.filter(name => before[name] !== after[name]);
		for (const name of different) {
			console.log(`${name}: ${describeDifference(before[name], after[name])}`);
			if (!keep) continue;
			for (const [version, text] of [["before", before[name]], ["after", after[name]]]) {
				fs.mkdirSync(path.join(keep, version), { recursive: true });
				if (text !== undefined) fs.writeFileSync(path.join(keep, version, `${name.replace(/[^A-Za-z0-9._-]+/g, "__")}.txt`), text);
			}
		}
		console.log(different.length ? `${different.length} of ${names.length} screens differ from ${commit}.` : `English is exactly as at ${commit}: ${names.length} screens, every character.`);
		return different.length ? 1 : 0;
	} finally {
		// Windows can hold on to a file for a moment. A folder left in the temp folder does no harm.
		try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
		catch (error) { console.error(`Couldn't delete ${folder}: ${error.message}`); }
	}
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.stderr || error); process.exitCode = 1; });
