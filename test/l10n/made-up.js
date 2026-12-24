// A made-up language with every string translated: each Latin letter becomes "ж", and
// what a translator must keep ({0}, `code`, links, icons, markup) stays. Whatever still
// reads as English on a screen in it is text no language can translate.
const path = require("node:path");
const { collectStrings, readText, root } = require("../../l10n/strings");

const KEPT = /(\{[^}]+\}|`[^`]+`|\]\([^)]+\)|\$\([a-z-]+\)|<[^>]+>|&[a-z]+;)/;
const LETTER = "ж";
const makeUp = english => english.split(KEPT).map((part, index) => index % 2 ? part : part.replace(/[A-Za-z]/g, LETTER)).join("");
const makeUpAll = entries => Object.fromEntries(entries.map(([key, english]) => [key, makeUp(english)]));

const getMadeUpBundle = () => makeUpAll([...collectStrings().keys()].map(english => [english, english]));
const getMadeUpManifest = () => makeUpAll(Object.entries(JSON.parse(readText(path.join(root, "package.nls.json")))));

module.exports = { LETTER, getMadeUpBundle, getMadeUpManifest };
