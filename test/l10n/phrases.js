// The English still read on a surface captured in the made-up language: phrases
// of two or more English words in visible text. Visible text is markup text
// nodes, display attributes (title, aria-label, placeholder, alt, label), and
// quoted literals in page scripts that start with a capital and hold a space
// (display text such as "Dual View", not code such as "solid"). Program text,
// the manifest (covered by its own key check), and model data are not shown
// to the user as prose and are skipped.
const SKIPPED_SURFACES = /^manifest$|\/decomposition$|^codex\/|\/nMap$/;
const PHRASE = /[A-Za-z][A-Za-z'’]*(?:-[A-Za-z]+)*(?:[ ,]+[A-Za-z][A-Za-z'’]*(?:-[A-Za-z]+)*)+/g;

const decode = text => text.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");

function visibleText(surface) {
	const pieces = [];
	const markup = text => {
		for (const match of text.matchAll(/>([^<>]+)</g)) pieces.push(match[1]);
		for (const match of text.matchAll(/\b(?:title|aria-label|placeholder|alt|label)="([^"]*)"/g)) pieces.push(match[1]);
	};
	let rest = surface.replace(/<style\b[\s\S]*?<\/style>/g, " ");
	rest = rest.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (all, attributes, body) => {
		if (/application\/json/.test(attributes)) return " ";
		// Only the script's literals can be shown; its code cannot.
		for (const match of body.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
			const literal = (match[1] ?? match[2] ?? match[3]).replace(/\$\{[^}]*\}/g, " ");
			if (/<[a-z][^>]*>/i.test(literal)) markup(`>${literal}<`);
			else if (/^[A-Z][^]*\s/.test(literal) && !/[{};=]/.test(literal)) pieces.push(literal);
		}
		return " ";
	});
	if (/<[a-z!][^>]*>/i.test(rest)) {
		markup(`>${rest}<`);
	} else pieces.push(rest);
	return pieces.map(decode).join("\n");
}

// Code spans, links and command URIs are not prose.
const stripCode = text => text.replace(/\(needs a real host\)/g, " ").replace(/`[^`]*`/g, " ").replace(/\]\([^)]*\)/g, "]").replace(/command:[^\s)"']+/g, " ").replace(/\$\([a-z-]+\)/g, " ");

// Names that stay English by design: KAIJU's feature names.
const BRAND_WORDS = new Set(["KAIJU", "Kaiju", "NC", "Sense", "Vision", "Chronoblade", "Codex", "Coil", "Alias", "Alert", "Trace",
	"Decomposition", "Orphan", "Killer", "Rangefinder", "Reconstructor", "Warpaint", "N", "Map", "Macro", "Hunter", "Quick", "Toggles", "VS", "Code"]);
const isBrand = phrase => phrase.split(/[ ,]+/).every(word => BRAND_WORDS.has(word));
// Program comments and labels are written in capitals, and are program text.
const isShouted = phrase => !/[a-z]/.test(phrase);

function englishPhrases(surfaces) {
	const phrases = new Set();
	for (const [name, text] of Object.entries(surfaces)) {
		if (SKIPPED_SURFACES.test(name)) continue;
		for (const match of stripCode(visibleText(text)).matchAll(PHRASE)) {
			const phrase = match[0].replace(/[ ,]+$/, "").trim();
			if (!isBrand(phrase) && !isShouted(phrase)) phrases.add(phrase);
		}
	}
	return [...phrases].sort();
}

module.exports = { englishPhrases };
