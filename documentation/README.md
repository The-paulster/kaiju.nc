# KAIJU.NC Module Map

This folder documents the intended ownership of KAIJU.NC. It complements
[`MODULE_DEPENDENCIES.md`](../MODULE_DEPENDENCIES.md): that file answers
"what currently imports what"; these files answer "where should this behavior
live, and what should reuse it?"

```mermaid
flowchart TB
    host[Extension host] --> features[Feature modules]
    features --> meta[Meta shared capability module]
    grammar[Language support] --> editor[VS Code editor]
    meta --> features
```

| Module | Owns | Main shared connections |
| --- | --- | --- |
| [Extension host](extension-host.md) | Activation and registration | Every registered module |
| [Meta](meta.md) | Shared non-UI interpretation, models, and helpers | Used by feature modules |
| [Canned cycles](canned-cycles.md) | Shared cycle catalog, variant behavior, generated cycle moves, cycles made of files, and the cycle pictures | Dialect bindings, Motion Engine, Machine Mode, Codex |
| [Data access contracts](data-access.md) | Which shared API to call and which returned fields to present | Every feature consumer |
| [Machine Mode](kaiju-machine-mode.md) | The current machine, its bottom-bar identity and picker, the machine profile (including Controls and Safety), presets and machine sharing, the machines packaged examples bring, work-offset defaults and program overrides | Machine state, dialects, Alias state |
| [File Settings](kaiju-file-settings.md) | Read-only per-file settings inspection | Machine state, feature-owned settings snapshots, VS Code configuration |
| [Settings](kaiju-settings.md) | The KAIJU Settings page: explained, searchable settings with live examples and pictures | VS Code configuration, Reconstructor formatter, human number format |
| [Trace](kaiju-trace.md) | Passive execution-trace health status | Execution trace, Sense |
| [Codex](kaiju-codex.md) | Packaged user-reference navigation | Shared cycle catalog |
| [Localization](localization.md) | How text is translated without changing English, and how to add a language: manifest `%keys%`, `vscode.l10n.t`, `metaText`, the webview overlay, `l10n/` | Every feature that shows text; `MetaWebviewLocalization`, `MetaText` |
| [Language support](language-support.md) | G-code language declaration and token scopes | VS Code editor presentation |
| [Alert](kaiju-alert.md) | Editor diagnostics, machine safety warnings and per-file orphan-alert preferences | Text ranges, Alias state, shared macro inspection |
| [Alias](kaiju-alias.md) | Alias editing and mode state | Macro engine, text ranges |
| [Chronoblade](kaiju-chronoblade.md) | Cycle-time report | Motion engine, execution trace, machine mode |
| [Coil](kaiju-coil.md) | Sidebar view that draws circles, arcs, helixes and spirals and writes their code | Motion engine, execution trace, dialect, macro engine, machine mode, formatter, Sense's chosen occurrence |
| [Decomposition](kaiju-decomposition.md) | Readable execution trace | Macro engine, formatter, text ranges |
| [N Map](kaiju-n-map.md) | Map of N blocks, jumps and loops, with run counts | Execution trace, Program Sections, report source |
| [Orphan Killer](kaiju-orphan-killer.md) | Macro definition/reference report | Shared macro inspection |
| [Quick Toggles](kaiju-quick-toggles.md) | Context-menu switches for existing settings | Alert settings, machine settings |
| [Rangefinder](kaiju-rangefinder.md) | Tool/N-label selection | Tool model, text ranges |
| [Reconstructor](kaiju-reconstructor.md) | Document formatting and commenting code out | Its command and options files, machine semicolon and % delimiter defaults |
| [Sense](kaiju-sense.md) | Live editor hovers, N-label decorations, cursor status | Motion, macro, program-section, and text helpers |
| [Vision](kaiju-vision.md) | Motion inspection report and renderer | Motion engine, execution trace, Decomposition line mapping, Program Sections, machine mode and times, Sense's chosen occurrence |
| [Warpaint](kaiju-warpaint.md) | Tool stripes in the editor gutter | Tool model, machine mode |

## How to route a change

- A new calculation or parser needed by multiple features belongs in the
  appropriate part of [Meta](meta.md), not in a webview or editor decoration.
- A new presentation of an existing result belongs in the requesting feature.
- Before scanning source, interpreting a word, or executing control flow, check
  [Data access contracts](data-access.md) for the existing shared read model.
- A user setting stays beside the feature that owns its behavior. A quick
  toggle may expose that setting, but it does not own the behavior it toggles.
- Text a user reads is translated where it is presented, following
  [Localization](localization.md); English output never changes.
- A grammar/token color change belongs in [Language support](language-support.md),
  not in an extension-host feature.

When unsure, follow the narrowest existing owner first. Do not infer a shared
capability from a one-off need.

For regression expectations and real VS Code example checks, see
[Testing](testing.md).
