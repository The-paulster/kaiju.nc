# Localization (Japanese)

**Sources:** `package.nls.json`, `package.nls.ja.json`, `l10n/`,
`src/MetaWebviewLocalization.js`, and `vscode.l10n.t` calls in each feature.

## Responsibility

KAIJU.NC follows VS Code's display language. The translation is an overlay:
with VS Code in English, every text KAIJU.NC shows is exactly what it was
before translation began, character for character. A string with no
translation falls back to its English, so a partial translation is safe.

There is no KAIJU language setting. VS Code's own `Configure Display
Language` chooses.

## Where each kind of text is translated

| Text | How | Japanese lives in |
| --- | --- | --- |
| Manifest: commands, menus, settings, views | `package.json` holds `"%key%"`; English in `package.nls.json` | `package.nls.ja.json` |
| Extension-host text: hovers, status bar, messages, quick picks, diagnostics, panel titles | `vscode.l10n.t("English {0}", value)` in the owning feature | `l10n/ja/<owner>.json`, built into `l10n/bundle.l10n.ja.json` |
| Webview page text | The page module lists its English display strings and passes the rendered page through `localizeWebviewHtml(html, STRINGS, vscode.l10n.bundle)` | the same fragments and bundle |
| Codex pages | Not translated yet | — |

`l10n/ja/*.json` holds one fragment per owner (`sense.json`, `vision.json`, …)
so translations can be written side by side. `npm run l10n:build` merges them
into `l10n/bundle.l10n.ja.json`; two fragments that translate the same
English differently fail the build. Only the built bundle ships.

Words follow [`l10n/glossary.ja.md`](../l10n/glossary.ja.md).

## Rules

1. **English stays byte-identical.** Wrapping a string must not change its
   English output. `` `${count} moves` `` becomes
   `vscode.l10n.t("{0} moves", count)`; HTML escaping, spacing and
   punctuation stay where they were. `test/english-baseline.test.js` enforces
   this over every surface.
2. **The English is the key, written as a literal** at the `l10n.t` call
   (`vscode.l10n.t("Rapid move")`), never a variable or a computed string.
3. **Translate where the text is presented, not where it is calculated.** A
   feature wraps its own strings. `Meta*` modules return English (and should
   move to returning ids and values when their text is translated); they do
   not call `vscode.l10n`.
4. **Never translate program text.** Code KAIJU writes into a program,
   Decomposition output, formatter output, and the Codex stay English.
5. **Don't split a sentence into pieces to translate.** Japanese word order
   differs: translate the whole sentence with placeholders
   (`"{0} of {1} lines"`), not `"of"` on its own.
6. **English plurals.** `` `${n} move${n === 1 ? "" : "s"}` `` keeps its English
   logic; give each branch its own whole-sentence key
   (`n === 1 ? l10n.t("1 move") : l10n.t("{0} moves", n)`).
7. **Webview strings** must be display text everywhere they appear as a whole
   literal on that page. The overlay replaces whole text nodes, whole
   `title`/`aria-label`/`placeholder`/`alt`/`label` values, and whole quoted
   literals in page scripts; never JSON data scripts. Don't list a string that
   is also compared in code (`mode === "Mill"`). Text a page script assembles
   from pieces is not reached by the overlay; leave it English for now.
8. Strings evaluated at module load (`const TITLES = { 0: "Rapid move" }`) may
   be wrapped there: VS Code loads the bundle before the extension activates.

## Adding text

New user-facing text arrives with its Japanese, or the suite fails:

1. Wrap it (`vscode.l10n.t`, a manifest `%key%`, or the page's overlay list).
2. Add the Japanese to the owner's `l10n/ja/<owner>.json` (or
   `package.nls.ja.json`) and run `npm run l10n:build`.
3. Run `npm test`. If the text truly must stay English, add it to the reviewed
   list with `record.js --untranslated` and say why in the change.

## Tests

- `test/english-baseline.test.js`: the English guard. Captures every surface
  (manifest, Sense hovers on every word of every example, the bottom bar on
  every line, decorations, diagnostics, Decomposition output, every webview
  page, every command's messages, quick picks and prompts, the sidebar views,
  the Codex) and compares each with `test/english-baseline/baseline.json`.
  Re-recording the baseline is a person's decision for a deliberate English
  wording change only (`test/english-baseline/record.js`).
- `test/japanese.test.js`: the same capture in Japanese. Nothing throws,
  every page script still compiles, and program text stays English. Every
  string a page lists for the overlay has Japanese, and every bundle entry is
  still used. The **ratchet**: every English phrase still on screen in
  Japanese must be on the reviewed list `test/english-baseline/untranslated-ja.json`
  (today: text from `Meta*` modules, text page scripts assemble, machine and
  preset names). New English fails until it is translated or a person adds it
  on purpose; a phrase that gets translated must come off the list.
  `node test/english-baseline/record.js --untranslated` rewrites the list for
  review.
- `test/localization.test.js`: the bundle is built from the current
  fragments; every `package.nls.json` key and every `vscode.l10n.t` string has
  Japanese; manifest keys match; placeholders, `` `code` ``, link targets and codicons survive
  translation; the webview overlay's rules.

To read the output while working, dump every surface as text, in English or
Japanese, and diff or read the files:
`node test/english-baseline/record.js --dump /tmp/kaiju-ja --language ja`.
