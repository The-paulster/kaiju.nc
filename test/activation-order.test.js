const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Structural check, on purpose: running activate() needs most of the VS Code
// API. Machine Mode must register first because it loads saved per-program
// machine selections and custom G-code profiles that Alert, Sense and the
// formatter read during their own registration (the real-host integration
// suite covers activation itself).
test("Machine Mode registers before every feature that reads machine settings", () => {
	const source = fs.readFileSync(path.join(__dirname, "../src/extension.js"), "utf8");
	const body = source.slice(source.indexOf("function activate"), source.indexOf("function deactivate"));
	const calls = [...body.matchAll(/\b(register\w+)\(context\)/g)].map(match => match[1]);
	assert.equal(calls[0], "registerKaijuMachineMode");
	assert.equal(new Set(calls).size, calls.length, "each module registers once");
});
