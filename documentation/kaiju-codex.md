# KAIJU Codex

**Sources:** `src/kaijuCodex/index.js`, packaged Markdown in `codex/`.

Codex opens allowlisted user-reference topics in VS Code Markdown preview. It
owns documentation navigation, not cycle interpretation or binding persistence.
The *Your machine* page (`machine-mode.md`) explains the current machine,
presets and sharing, the Controls and Cycles keybinding tables, work offsets,
and machine-owned Chronoblade timings.
The *Safety alerts* topic (`safety.md`) explains the profile's Safety checks
and is linked from the Codex home page, Alerts, Your machine, and Quick Toggles.
Its example, `examples/08-safety-alerts.nc`, brings its own machine (see
[Machine Mode](kaiju-machine-mode.md)), so it shows every Safety warning
without changing the user's machines.
Its canned-cycle topics come from the shared MetaCannedCycles catalog. The
cycle index is linked from the Codex home page; each entry is also reachable
from the machine page's Cycles tab. Topic IDs resolve to packaged
paths, without accepting arbitrary webview paths or commands.

A cycle ID has the form `cycle.<mode>.<family>.<name>`, and its page is
`codex/canned-cycles/<mode>/<family>/<name>.md` (`getCycleCodexPage`); one made of files has
the ID `cycle.<name>` and its page in the folder of the maker its name ends with. So two
controls' variants with the same name never share a page. `CODEX_TOPICS` is
exported for tests, which check that every topic and every relative link in
the Codex resolves to a packaged file. Pages of cycles KAIJU doesn't support yet have no topic; the
cycle index links them.
