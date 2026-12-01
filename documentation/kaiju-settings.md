# KAIJU Settings

**Sources:** `src/kaijuSettings/` (`index.js`, `guide.js`, `pictures.js`)

## Responsibility

The KAIJU Settings page is a friendlier front door to KAIJU's settings. Every
setting still lives in VS Code's Settings, so `settings.json`, scopes and
Settings Sync keep working and the core options remain in VS Code's own
Settings UI. The page owns presentation only: grouping, plain-language
explanations, examples, pictures, filtering, and validated writes.

- **Settings list.** Read from `package.json` `contributes.configuration`, so a
  new setting appears automatically. `guide.js` adds an optional title, summary,
  example, picture and *core* flag; settings without a guide entry show their
  package description. A test fails if a guide entry names a setting that no
  longer exists.
- **Examples are real.** Group examples are produced by the Reconstructor's
  `formatDocumentText` (Format Document) and `MetaHumanFormat.formatHumanNumber`
  (numbers) with the current settings, so they can never disagree with KAIJU.
- **Pictures.** `pictures.js` holds theme-aware SVG drawings injected with
  `Function.prototype.toString`. They redraw from the current values, and from
  the typed value before it is saved.
- **Writes.** `validateUpdate` checks the key and the value's type, range and
  allowed options before anything is written. Updates go to the scope that
  already holds the value (Workspace folder, Workspace, else User); Reset
  removes the value there. Arrays and objects open `settings.json`.
- **Commands.** `kaijuNC.settings` (optionally with a setting key to focus).
  The page links to Select Machine and the machine page, and refreshes when any
  `kaijuNC` setting changes.

## Connections

- Reads `package.json`, VS Code configuration, the Reconstructor formatter and
  `MetaHumanFormat`.
- Runs only allowlisted commands from webview messages.
- Uses a nonce-based Content Security Policy; all text is escaped.
