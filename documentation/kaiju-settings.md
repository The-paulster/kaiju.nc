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
  package description. When a guide summary exists, the package description is
  folded into a collapsed *VS Code description*. A test fails if a guide entry
  names a setting that no longer exists.
- **Machines by name.** The current machine
  (`kaijuNC.machineProfiles.defaultProfile`) and Generic Machine's bindings
  (`kaijuNC.gCodeDialect.defaultProfile`) are chosen from lists of the machines
  and G-code tables that exist (`MetaMachineMode.getMachineProfileState`,
  `MetaGCodeDialect.getGCodeDialectProfiles`), shown by name. A saved ID that no
  longer exists stays listed as *(not found)*. Choosing a machine goes through
  `setCurrentMachine`, the same path as the bottom-bar picker.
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
  `kaijuNC` setting changes. A refresh leaves the control that has the focus in place
  (`redrawAround`), so what is being typed isn't lost or half saved.

## Connections

- Reads `package.json`, VS Code configuration, the Reconstructor formatter,
  `MetaHumanFormat`, and the machine and G-code table lists from
  `MetaMachineMode` and `MetaGCodeDialect`; sets the current machine through
  `MetaMachineMode.setCurrentMachine`.
- Runs only allowlisted commands from webview messages.
- Uses a nonce-based Content Security Policy (`MetaWebviewSecurity`); all text is escaped.
