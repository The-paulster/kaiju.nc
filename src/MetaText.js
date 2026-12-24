// Role: English that Meta writes for people to read, made translatable without
// Meta calling VS Code. A Meta module builds such text with
//   metaText("Arc chord {0} is longer than diameter {1} allowed by R{2}.", a, b, c)
// which returns exactly the English it always returned (values filled in as
// vscode.l10n.t fills them) and remembers the template. Meta's results stay
// plain English strings, so code that reads or compares them is unaffected.
//
// A feature passes such text through localizeMetaText(text, vscode.l10n.bundle)
// where it shows it. With no bundle (VS Code in English) the text comes back
// unchanged. Otherwise the template that produced it is found, translated,
// and filled with the same values; a value that is itself Meta text (a label
// inside a sentence) is translated too. Text no template produced, or whose
// template has no translation, stays English. Pure: no vscode, no I/O.
const templates = new Map();
let ordered;

function fill(template, values) {
	if (!values.length) return template;
	return template.replace(/{(\d+)}/g, (match, index) => values[index] ?? match);
}

function metaText(template, ...values) {
	if (!templates.has(template)) {
		templates.set(template, undefined);
		ordered = undefined;
	}
	return fill(template, values);
}

// The pattern that recognises a template's output: literal text exact, each
// {n} any text. Longer literal parts are tried first, so the most specific
// template wins.
function compile(template) {
	const parts = template.split(/{(\d+)}/);
	let source = "^", order = [];
	parts.forEach((part, index) => {
		if (index % 2) { source += "([\\s\\S]+?)"; order.push(Number(part)); }
		else source += part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	});
	return { pattern: new RegExp(`${source}$`), order, literal: parts.filter((_, index) => index % 2 === 0).join("").length };
}

function getOrdered() {
	if (!ordered) {
		for (const [template, compiled] of templates) if (!compiled) templates.set(template, compile(template));
		ordered = [...templates].sort((a, b) => b[1].literal - a[1].literal);
	}
	return ordered;
}

function translationOf(bundle, english) {
	const entry = Object.hasOwn(bundle, english) ? bundle[english] : undefined;
	if (typeof entry === "string") return entry;
	return entry && typeof entry.message === "string" ? entry.message : undefined;
}

function localizeMetaText(text, bundle) {
	if (!bundle || typeof text !== "string" || !text) return text;
	if (templates.has(text) && !/{\d+}/.test(text)) return translationOf(bundle, text) ?? text;
	for (const [template, { pattern, order }] of getOrdered()) {
		if (!order.length) continue;
		const match = pattern.exec(text);
		if (!match) continue;
		const translated = translationOf(bundle, template);
		if (translated === undefined) return text;
		const values = [];
		order.forEach((index, position) => { values[index] = localizeMetaText(match[position + 1], bundle); });
		return fill(translated, values);
	}
	// A reason can start with whose it is: "Lathe 3: Tool change Z must be a number or blank."
	const start = text.indexOf(": ") + 2;
	return start === 1 ? text : text.slice(0, start) + localizeMetaText(text.slice(start), bundle);
}

// Every template Meta has written so far, for the translation tests.
function getMetaTemplates() {
	return [...templates.keys()];
}

module.exports = { metaText, localizeMetaText, getMetaTemplates };
