# Localization

**Sources:** `package.nls.json`, `l10n/`, `src/MetaWebviewLocalization.js`,
`src/MetaText.js`, and `vscode.l10n.t` calls in each feature.

## Responsibility

KAIJU.NC follows VS Code's display language (`Configure Display Language`);
it has no language setting of its own. Japanese is the first translation.
Every language works the same way, and adding one needs no code.

The translation is an overlay. In English every text, page and layout is
exactly what it would be without it, character for character. A string a
language hasn't translated shows in English, so a partial translation is safe.

## Add or update a language

1. `npm run l10n:language -- de` makes `l10n/de/` with every string KAIJU.NC
   has. Run it again later: it adds new strings, takes out the ones that are
   gone, and keeps what is translated. Use VS Code's language codes: `de`,
   `es`, `fr`, `it`, `ko`, `pt-br`, `zh-cn`, `zh-tw`, …
2. Fill in the empty translations. The English is on the left. Keep `{0}`,
   `` `code` ``, link targets and `$(icons)` as they are; `{0}` and `{1}` can
   change places.
3. `npm run l10n:build` writes what VS Code loads: `package.nls.de.json` and
   `l10n/bundle.l10n.de.json`. Only these are in the extension package.
4. `npm test` checks the language, and lists what still shows in English.

A word list keeps one name for one thing across features. Japanese has
[`l10n/glossary.ja.md`](../l10n/glossary.ja.md).

## What stays English

- The Codex.
- Code KAIJU.NC writes: Decomposition output, the formatter, inserted lines.
- Feature names, and machine presets (makers' names and their manuals).
- What is wrong with a canned cycle's card or with a hand-edited setting: these
  messages quote the file's own words.
- The few phrases in `test/l10n/untranslated.json`.

## Where each kind of text is translated

| Text | How | File in `l10n/<language>/` |
| --- | --- | --- |
| Commands, menus, settings, views | `"%key%"` in `package.json`, English in `package.nls.json` | `manifest.json` |
| Hovers, status bar, messages, quick picks, diagnostics, panel titles | `vscode.l10n.t("English {0}", value)` in the feature | the feature's, such as `sense.json` |
| Text a `Meta*` module writes: code names, warnings, Trace problems, cycle and machine names | `metaText("English {0}", value)` in the module, `localizeMetaText(text, vscode.l10n.bundle)` in the feature that shows it | `meta.json` |
| Webview pages | the page lists its strings and passes the finished page through `localizeWebviewHtml(html, STRINGS, vscode.l10n.bundle)` | the feature's |

## Rules for code

1. **English stays the same, character for character.** Wrapping text changes
   nothing else: spacing, punctuation and HTML escaping stay where they were.
   After touching wrapped text, run
   `npm run l10n:compare-english -- <commit>`.
2. **The English is the key, written out at the call.** Never a variable:
   `vscode.l10n.t("{0} moves", count)`, not `` vscode.l10n.t(`${count} moves`) ``.
3. **Translate where text is shown, not where it is made.** `Meta*` modules
   never call `vscode.l10n`. `metaText` returns the same English as before, so
   code that reads or compares it isn't affected, and `localizeMetaText` finds
   the template again. Never call it on text that code still compares. Don't
   mark a template of only placeholders and punctuation (`"{0}: {1}"`): it
   would match any text.
4. **Whole sentences, never pieces.** Word order differs between languages:
   `"{0} of {1} lines"`, not `"of"`. Give one and many a sentence each:
   `n === 1 ? l10n.t("1 move") : l10n.t("{0} moves", n)`.
5. **Compare values, not words.** `choice === "Update"` fails once the button
   is translated. Compare with the same translated constant, or with an id.
6. **Never translate program text.** A control may reject other letters.

### Webview pages

The overlay replaces a listed string where it is a whole text node, a whole
`title`, `aria-label`, `placeholder`, `alt` or `label`, or a whole quoted
literal in a page script. It never touches JSON data. So don't list a word the
script also compares or uses as a key (`mode === "Mill"`).

A sentence the script builds from pieces is listed with `sentence`, with the
script expressions that fill it:

```js
sentence("No moves on {0} in this report.", "lines.name")
// "No moves on " + lines.name + " in this report."
```

`Meta*` text a page shows is translated before the page gets it, and only
when a language is loaded.

## Tests

- `test/localization.test.js` checks each language's files: built and current,
  nothing left over, placeholders and links kept. It also covers `metaText`
  and the overlay.
- `test/languages.test.js` runs every screen in a made-up language where all
  text is translated. Nothing may break, code KAIJU.NC writes must stay as it
  is, and text that still reads as English must be on the reviewed list
  `test/l10n/untranslated.json`. New text that isn't wrapped fails here. Wrap
  it, or add it to the list and say why in the change.
- `npm run l10n:compare-english -- <commit>` captures every screen at that
  commit and now, in English, and lists each difference. It takes a minute or
  two. It isn't part of `npm test`, because a change of wording on purpose is
  a difference too.

A missing translation is a warning in the test output, never a failure.

## Limits

- One and many are the only plural forms. Languages with more, such as Polish
  and Russian, need wording that works for every number.
- Pages aren't laid out from right to left.
