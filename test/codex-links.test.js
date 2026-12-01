const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("./helpers");
const { CODEX_TOPICS, getCycleCodexPage } = require("../src/kaijuCodex");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");

const CODEX_ROOT = path.join(__dirname, "..", "codex");

function markdownFiles(directory = CODEX_ROOT) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const fullPath = path.join(directory, entry.name);
		if (entry.isDirectory()) return markdownFiles(fullPath);
		return entry.name.endsWith(".md") ? [fullPath] : [];
	});
}

test("every cycle opens its own Codex page, and the page exists", () => {
	const pages = CANNED_CYCLES.map(entry => getCycleCodexPage(entry.id));
	assert.equal(new Set(pages).size, pages.length, "no two cycles share a page");
	for (const entry of CANNED_CYCLES) {
		assert.equal(CODEX_TOPICS[entry.id], getCycleCodexPage(entry.id));
		assert.ok(fs.existsSync(path.join(CODEX_ROOT, CODEX_TOPICS[entry.id])), `${entry.id} has a page`);
	}
	assert.equal(getCycleCodexPage("cycle.mill.haas.peckDrilling"), "canned-cycles/mill/haas/peckDrilling.md", "a second control's variant gets a separate page");
	assert.notEqual(getCycleCodexPage("cycle.mill.haas.peckDrilling"), getCycleCodexPage("cycle.mill.fanuc.peckDrilling"));
});

test("every Codex topic and every relative link in the Codex points at a packaged file", () => {
	for (const [topic, page] of Object.entries(CODEX_TOPICS)) assert.ok(fs.existsSync(path.join(CODEX_ROOT, page)), `topic ${topic} -> ${page}`);
	const broken = [];
	for (const file of markdownFiles()) {
		const text = fs.readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
		for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
			if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
			const resolved = path.resolve(path.dirname(file), decodeURIComponent(target.split("#")[0]));
			if (!fs.existsSync(resolved)) broken.push(`${path.relative(CODEX_ROOT, file)} -> ${target}`);
		}
	}
	assert.deepEqual(broken, []);
});
