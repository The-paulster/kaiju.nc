// Runs the regression suite with Node's coverage and fails if any file in
// src/ is never loaded by a test. Also prints the files with the lowest line
// coverage. Line coverage counts a template string as covered once its
// function runs, so treat the figures as a floor check, not a quality score.
// Usage: npm run test:coverage   (writes coverage/lcov.info)
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
// Files allowed to stay unloaded, each with the reason. Keep this list short.
const KNOWN_UNLOADED = {
	"src/kaijuRangefinder/options.js": "empty placeholder; Rangefinder has no settings and nothing requires it"
};
const lcovPath = path.join(root, "coverage", "lcov.info");
const toPosix = file => file.split(path.sep).join("/");
const testFiles = fs.readdirSync(__dirname).filter(name => name.endsWith(".test.js")).sort().map(name => path.join("test", name));

fs.mkdirSync(path.dirname(lcovPath), { recursive: true });
const run = spawnSync(process.execPath, [
	"--test",
	"--experimental-test-coverage",
	"--test-reporter=spec", "--test-reporter-destination=stdout",
	"--test-reporter=lcov", `--test-reporter-destination=${lcovPath}`,
	...testFiles
], { cwd: root, stdio: "inherit" });
if (run.status !== 0) process.exit(run.status || 1);

function sourceFiles(directory) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const fullPath = path.join(directory, entry.name);
		if (entry.isDirectory()) return sourceFiles(fullPath);
		return entry.name.endsWith(".js") ? [path.relative(root, fullPath)] : [];
	});
}

const covered = new Map();
let current;
for (const line of fs.readFileSync(lcovPath, "utf8").split(/\r?\n/)) {
	if (line.startsWith("SF:")) current = { file: path.relative(root, line.slice(3)), found: 0, hit: 0 };
	else if (line.startsWith("LF:")) current.found = Number(line.slice(3));
	else if (line.startsWith("LH:")) current.hit = Number(line.slice(3));
	else if (line === "end_of_record" && current) covered.set(current.file, current);
}

const sources = sourceFiles(path.join(root, "src"));
const loaded = sources.filter(file => covered.has(file)).map(file => covered.get(file));
const percent = record => record.found ? 100 * record.hit / record.found : 100;
const totals = loaded.reduce((sum, record) => ({ found: sum.found + record.found, hit: sum.hit + record.hit }), { found: 0, hit: 0 });

console.log(`\nLine coverage of src/: ${percent(totals).toFixed(1)}% over ${loaded.length} files.`);
console.log("Lowest files:");
for (const record of [...loaded].sort((left, right) => percent(left) - percent(right)).slice(0, 12)) {
	console.log(`  ${percent(record).toFixed(1).padStart(5)}%  ${toPosix(record.file)}`);
}

for (const [file, reason] of Object.entries(KNOWN_UNLOADED)) {
	if (sources.some(source => toPosix(source) === file) && !covered.has(path.normalize(file))) console.log(`Known unloaded: ${file} (${reason})`);
}
const neverLoaded = sources.filter(file => !covered.has(file) && !KNOWN_UNLOADED[toPosix(file)]);
if (neverLoaded.length) {
	console.error(`\nThese src/ files are never loaded by any test:\n${neverLoaded.map(file => `  ${toPosix(file)}`).join("\n")}`);
	process.exit(1);
}
console.log("Every other src/ file is loaded by at least one test.");
