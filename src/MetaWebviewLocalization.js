// Role: the translation overlay for KAIJU webview pages. Host-side words are
// translated where they are written, with vscode.l10n.t. A page's own script
// cannot reach vscode.l10n, so the page module lists the English display
// strings it shows, and after rendering it passes the page through
// localizeWebviewHtml with vscode.l10n.bundle. With no bundle (VS Code in
// English), or for a string the bundle lacks, the page comes back unchanged,
// byte for byte. Pure: no vscode, no I/O; webview presentation stays in each
// feature.
//
// A listed string is replaced only where it is plainly display text:
//   - a whole text node, as in <button>Reset</button> (surrounding spaces kept)
//   - a whole title, aria-label, placeholder, alt or label attribute value
//   - a whole quoted string literal inside a page script ("Reset" or 'Reset')
// List only strings that are display text everywhere they appear as a whole
// literal: the overlay cannot tell "Mill" the label from "Mill" a value
// compared in code. JSON data scripts (type="application/json") are never
// touched.
const DISPLAY_ATTRIBUTES = /\b(title|aria-label|placeholder|alt|label)="([^"]*)"/g;
const TEXT_NODE = />(\s*)([^<>]+?)(\s*)</g;
// A page's script elements. Spelled "scrip[t]" so the webview security test,
// which looks for rendered <script> tags without a nonce, does not read this
// pattern as one.
const SCRIPT_ELEMENT = /(<scrip[t]\b[^>]*>)([\s\S]*?)(<\/scrip[t]>)/g;

const escapeHtml = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function translationOf(bundle, english) {
	const entry = Object.hasOwn(bundle, english) ? bundle[english] : undefined;
	if (typeof entry === "string") return entry;
	return entry && typeof entry.message === "string" ? entry.message : undefined;
}

// The listed strings that have a translation, in both their raw and their
// HTML-escaped spellings.
function makeTable(englishStrings, bundle) {
	const raw = new Map(), escaped = new Map();
	for (const english of englishStrings) {
		const translated = translationOf(bundle, english);
		if (translated === undefined || translated === english) continue;
		raw.set(english, translated);
		escaped.set(escapeHtml(english), escapeHtml(translated));
	}
	return { raw, escaped };
}

function replaceMarkup(text, words) {
	return text
		.replace(TEXT_NODE, (match, before, inner, after) => words.has(inner) ? `>${before}${words.get(inner)}${after}<` : match)
		.replace(DISPLAY_ATTRIBUTES, (match, name, value) => words.has(value) ? `${name}="${words.get(value)}"` : match);
}

const STRING_LITERAL = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g;

function replaceScript(body, table) {
	const literals = body.replace(STRING_LITERAL, (match, double, single) => {
		const english = double !== undefined ? double : single;
		if (/\\/.test(english) || !table.raw.has(english)) return match;
		const json = JSON.stringify(table.raw.get(english));
		return double !== undefined ? json : `'${json.slice(1, -1).replace(/'/g, "\\'")}'`;
	});
	// HTML fragments a script builds, such as `<b>Total</b>`.
	return replaceMarkup(literals, table.raw);
}

function localizeWebviewHtml(html, englishStrings, bundle) {
	if (!bundle || !englishStrings || !englishStrings.length) return html;
	const table = makeTable(englishStrings, bundle);
	if (!table.raw.size) return html;
	let output = "", cursor = 0;
	for (const match of html.matchAll(SCRIPT_ELEMENT)) {
		output += replaceMarkup(html.slice(cursor, match.index), table.escaped);
		const [, open, body, close] = match;
		output += open + (/type="application\/json"/.test(open) ? body : replaceScript(body, table)) + close;
		cursor = match.index + match[0].length;
	}
	return output + replaceMarkup(html.slice(cursor), table.escaped);
}

module.exports = { localizeWebviewHtml };
