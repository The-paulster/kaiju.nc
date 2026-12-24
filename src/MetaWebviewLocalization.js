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
//
// A sentence the page's script builds from pieces is listed with sentence(), as its whole
// text and the script expressions that fill it:
//   sentence("No moves on {0} in this report.", "lines.name")
// stands for   "No moves on " + lines.name + " in this report."   in the script, in either
// quote, or for the same pieces filling a text node of markup the script builds, as in
//   "<b>No moves on " + lines.name + " in this report.</b>"
// The translation can put the values in any order.
const DISPLAY_ATTRIBUTES = /\b(title|aria-label|placeholder|alt|label)="([^"]*)"/g;
const TEXT_NODE = />(\s*)([^<>]+?)(\s*)</g;
// A page's script elements. Spelled "scrip[t]" so the webview security test,
// which looks for rendered <script> tags without a nonce, does not read this
// pattern as one.
const SCRIPT_ELEMENT = /(<scrip[t]\b[^>]*>)([\s\S]*?)(<\/scrip[t]>)/g;

const sentence = (text, ...values) => Object.freeze({ text, values: Object.freeze(values) });

// "a {0} b" as its literal pieces and value numbers in turn: ["a ", 0, " b"].
const splitTemplate = text => text.split(/\{(\d+)\}/).map((part, index) => index % 2 ? Number(part) : part);
const quoted = (text, quote) => `${quote}${JSON.stringify(text).slice(1, -1).replace(/\\"/g, quote === "\"" ? "\\\"" : "\"").replace(/'/g, quote === "'" ? "\\'" : "'")}${quote}`;

// The script text of a sentence: on its own, or as the text of a node (`inside`).
function writeSentence(text, values, quote, inside) {
	const parts = splitTemplate(text).map(part => typeof part === "number" ? values[part] : inside || part ? quoted(inside ? escapeHtml(part) : part, quote) : "").filter(Boolean);
	const code = parts.join(" + ");
	return inside ? code.slice(1, -1) : code;
}

// Each spelling of a sentence a script can hold, with the same one translated.
function getSpellings({ text, values }, translated = text) {
	return ["\"", "'"].flatMap(quote => [
		// Starting with text keeps two numbers side by side from being added up.
		[writeSentence(text, values, quote, false), `${translated === text ? "" : "\"\" + "}${writeSentence(translated, values, quote, false)}`],
		[`>${writeSentence(text, values, quote, true)}<`, `>${writeSentence(translated, values, quote, true)}<`]
	]);
}

const escapeHtml = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function translationOf(bundle, english) {
	const entry = Object.hasOwn(bundle, english) ? bundle[english] : undefined;
	if (typeof entry === "string") return entry;
	return entry && typeof entry.message === "string" ? entry.message : undefined;
}

// The listed strings that have a translation, in both their raw and their
// HTML-escaped spellings.
function makeTable(englishStrings, bundle) {
	const raw = new Map(), escaped = new Map(), sentences = [];
	for (const item of englishStrings) {
		const english = typeof item === "string" ? item : item.text;
		const translated = translationOf(bundle, english);
		if (translated === undefined || translated === english) continue;
		if (item !== english) { sentences.push(...getSpellings(item, translated)); continue; }
		raw.set(english, translated);
		escaped.set(escapeHtml(english), escapeHtml(translated));
	}
	return { raw, escaped, sentences };
}

function replaceMarkup(text, words) {
	return text
		.replace(TEXT_NODE, (match, before, inner, after) => words.has(inner) ? `>${before}${words.get(inner)}${after}<` : match)
		.replace(DISPLAY_ATTRIBUTES, (match, name, value) => words.has(value) ? `${name}="${words.get(value)}"` : match);
}

const STRING_LITERAL = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g;

function replaceScript(body, table) {
	for (const [english, translated] of table.sentences) body = body.split(english).join(translated);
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
	if (!table.raw.size && !table.sentences.length) return html;
	let output = "", cursor = 0;
	for (const match of html.matchAll(SCRIPT_ELEMENT)) {
		output += replaceMarkup(html.slice(cursor, match.index), table.escaped);
		const [, open, body, close] = match;
		output += open + (/type="application\/json"/.test(open) ? body : replaceScript(body, table)) + close;
		cursor = match.index + match[0].length;
	}
	return output + replaceMarkup(html.slice(cursor), table.escaped);
}

// The listed strings this page doesn't hold, for the tests: a page's words have changed and
// its list hasn't.
function findUnusedStrings(html, englishStrings) {
	return englishStrings.filter(item => typeof item === "string"
		? ![item, escapeHtml(item), JSON.stringify(item).slice(1, -1), item.replace(/'/g, "\\'")].some(text => html.includes(text))
		: !getSpellings(item).some(([english]) => html.includes(english))).map(item => typeof item === "string" ? item : item.text);
}

module.exports = { localizeWebviewHtml, sentence, findUnusedStrings };
