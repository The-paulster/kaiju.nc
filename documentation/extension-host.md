# Extension Host

**Source:** `src/extension.js`

## Responsibility

The extension host is the composition root. On activation it registers each
feature module and the passive execution service. It owns no feature behavior,
parsing, report UI, or configuration policy.

## Connections

- **Registers:** Reconstructor, Sense, Alias, Orphan Killer, Alert,
  Chronoblade, Vision, Decomposition, Machine Mode (including the G-code
  profile editor), Trace, N Map, Compass, Rangefinder,
  Warpaint, Quick Toggles, File Settings, and the shared passive Trace service.
- **Does not depend on:** feature implementation details beyond their exported
  registration functions.

## Editor context menu

`package.json` contributes the menu. Only Vision, Chronoblade and Quick Toggles
(a submenu, at the bottom) are kept within quick reach; everything else goes in a submenu, so adding
a feature doesn't lengthen the menu.

| Submenu | Holds |
| --- | --- |
| **KAIJU Edit** | Features that change or select program text |
| **KAIJU Inspect** | Reports and views other than Vision and Chronoblade |
| **KAIJU Machine** | Choosing, editing and sharing machines |
| **KAIJU Help & Settings** | Codex, Settings, and File Settings when switched on |
| **KAIJU Quick Toggles** | On/Off switches for existing settings |

## Boundary

Add a registration here only after the feature module is independently
responsible for its behavior. Do not solve a feature issue by placing logic in
`extension.js`.
