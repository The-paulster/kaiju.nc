const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeWebviewNonce, escapeScriptJson } = require("../src/MetaWebviewSecurity");

const SOURCE_ROOT = path.join(__dirname, "..", "src");

function sourceFiles(directory = SOURCE_ROOT) {
	return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const fullPath = path.join(directory, entry.name);
		if (entry.isDirectory()) return sourceFiles(fullPath);
		return entry.name.endsWith(".js") ? [fullPath] : [];
	});
}

test("nonces are random, long and safe inside a CSP source expression", () => {
	const nonces = new Set(Array.from({ length: 200 }, makeWebviewNonce));
	assert.equal(nonces.size, 200);
	for (const nonce of nonces) {
		assert.match(nonce, /^[A-Za-z0-9_-]+$/);
		assert.ok(nonce.length >= 32, "at least 24 random bytes");
	}
});

test("script JSON can't close its tag and still parses to the same value", () => {
	const separator = String.fromCharCode(0x2028) + String.fromCharCode(0x2029);
	const value = { comment: "(</script><script>alert(1)</script>)", separators: `a${separator}b`, nested: [1, "<!--"] };
	const text = escapeScriptJson(value);
	assert.doesNotMatch(text, /</);
	assert.ok(!text.includes(String.fromCharCode(0x2028)) && !text.includes(String.fromCharCode(0x2029)));
	assert.deepEqual(JSON.parse(text), value);
});

test("every webview script carries a nonce, and features use the shared nonce helper", () => {
	const problems = [];
	for (const file of sourceFiles()) {
		const relative = path.relative(SOURCE_ROOT, file);
		const lines = fs.readFileSync(file, "utf8").split("\n");
		lines.forEach((line, index) => {
			if (/^\s*\/\//.test(line)) return;
			for (const match of line.matchAll(/<script\b[^>]*>/g)) {
				if (!/\bnonce=/.test(match[0])) problems.push(`${relative}:${index + 1} has a <script> without a nonce`);
			}
		});
		const text = lines.filter(line => !/^\s*\/\//.test(line)).join("\n");
		if (relative !== "MetaWebviewSecurity.js" && /function\s+makeWebviewNonce\b/.test(text)) problems.push(`${relative} defines its own nonce helper`);
		if (/<script\b/.test(text) && !/Content-Security-Policy/.test(text)) problems.push(`${relative} renders a script without a Content-Security-Policy`);
	}
	assert.deepEqual(problems, []);
});
