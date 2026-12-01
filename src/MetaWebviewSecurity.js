// Role: shared, pure helpers that keep KAIJU webviews safe. Every webview uses
// a Content Security Policy with a per-render nonce, and embeds data in
// <script> tags only through escapeScriptJson so "</script>" in a program can
// never close the tag. Webview presentation itself stays in each feature.
const { randomBytes } = require("crypto");

// A cryptographically random nonce, valid in a CSP source expression.
function makeWebviewNonce() {
	return randomBytes(24).toString("base64").replace(/[+/=]/g, char => ({ "+": "-", "/": "_", "=": "" })[char]);
}

// JSON for a <script> element: "<" is escaped so the data can't end the tag,
// and the two Unicode line separators are escaped for older script parsers.
const LINE_SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, "g");

function escapeScriptJson(value) {
	return JSON.stringify(value)
		.replace(/</g, "\\u003c")
		.replace(LINE_SEPARATORS, char => `\\u${char.charCodeAt(0).toString(16)}`);
}

module.exports = { makeWebviewNonce, escapeScriptJson };
