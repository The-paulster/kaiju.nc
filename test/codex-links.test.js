const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("./helpers");
const { CODEX_TOPICS, getCycleCodexPage } = require("../src/kaijuCodex");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");
const { getMachinePresets } = require("../src/MetaMachinePresets");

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

test("every cycle page says which manual it comes from, and the page", () => {
	const pages = ["mill", "lathe"].flatMap(mode => markdownFiles(path.join(CODEX_ROOT, "canned-cycles", mode)));
	assert.ok(pages.length >= CANNED_CYCLES.length);
	for (const page of pages) {
		const source = fs.readFileSync(page, "utf8").match(/^\*\*Source:\*\* (.*)$/m);
		assert.ok(source, `${page} names its source`);
		// A manual that is a web page has a link instead of a page number.
		assert.match(source[1], /\bp\. \d|\]\(https:/, page);
	}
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

test("each cycle KAIJU doesn't support has a page that says why, and stays true", () => {
	const unsupported = Object.entries(require("../tools/cycle-pictures/unsupported.json"));
	const list = fs.readFileSync(path.join(CODEX_ROOT, "canned-cycles", "README.md"), "utf8");
	const lathes = getMachinePresets().filter(({ machine }) => machine.bindings?.lathe);
	assert.ok(unsupported.length > 0);
	for (const [name, pictures] of unsupported) {
		const text = fs.readFileSync(path.join(CODEX_ROOT, "canned-cycles", `${name}.md`), "utf8").replace(/\r\n/g, "\n");
		assert.match(text, /^\*\*KAIJU support:\*\* Not supported$/m, name);
		assert.match(text, /^## Why KAIJU doesn't support (?:it|them)\n\n- \*\*/m, `${name} gives a reason`);
		assert.match(text, /^## What you see instead$/m, name);
		assert.ok(list.split(/\r?\n/).some(line => line.includes(`(${name}.md)`) && line.endsWith("| Not supported |")), `${name} is in the cycle list`);
		// Once a card or a preset covers the code, the page has to change with it.
		const maker = name.split("/")[1];
		const codes = new Set(Object.values(pictures));
		for (const cycle of CANNED_CYCLES.filter(cycle => cycle.mode === "lathe" && getCycleCodexPage(cycle.id).includes(`/${maker}/`))) {
			assert.ok(!codes.has(`G${cycle.commonCode}`), `${cycle.id} has ${name}'s code`);
		}
		for (const { preset, machine } of lathes.filter(({ preset }) => preset.id.startsWith(maker))) {
			for (const [id, binding] of Object.entries(machine.bindings.lathe)) assert.ok(!id.startsWith("cycle.") || !codes.has(`G${binding?.code}`), `${preset.id} gives ${id} ${name}'s code`);
		}
	}
	const files = markdownFiles(path.join(CODEX_ROOT, "canned-cycles")).filter(file => /^\*\*KAIJU support:\*\* Not supported/m.test(fs.readFileSync(file, "utf8")));
	assert.equal(files.length, unsupported.length, "no page is missing from unsupported.json");
});
