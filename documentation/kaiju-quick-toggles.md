# KAIJU Quick Toggles

**Source:** `src/kaijuQuickToggles/index.js`

## Responsibility

Quick Toggles supplies high-frequency context-menu commands that flip existing
KAIJU settings and maintain the VS Code context keys that choose the visible
On/Off command. It exposes the out-of-order N-alert and unbound G-code alert
settings. The latter controls `kaijuNC.alerts.unboundGCodes.enabled` and appears
as **Unbound G-code Alerts: On/Off**, defaulting to Off. Both follow the active document's setting
and preserve its existing workspace-folder, workspace, or global scope.

**Block Delete: On/Off** flips `kaijuNC.machineProfiles.blockDelete`, owned by
`MetaMachineMode`. The menu label shows the current state; it defaults to Off.

**Tool Change Z Alerts: On/Off** flips `kaijuNC.alerts.toolChangeZ.enabled`
(default On). Turning it on says so when the machine, read through
`MetaMachineMode`, has no `toolChangeZ` to check against.

## Connections

- **Orphan alerts: On/Off** shows the current file's effective state and toggles
  a remembered override for that file through Alert's state API. It displays no
  notification. Files without an override follow
  `kaijuNC.alerts.orphanAlerts.enabled` (default On). File overrides take
  precedence over that default and do not change other files or Settings.
- Writes settings owned by Alert and `MetaMachineMode`.
- Is registered by the Extension Host and represented in `package.json` menus.

- `codex/quick-toggles.md` lists every toggle and its setting; a test checks it
  against the menu.

## Boundary

Quick Toggles owns neither the setting's behavior nor its validation. Add a
toggle only for an already-owned, useful setting; implement changes to Alert
behavior in its owning module. Warpaint is intentionally absent here while its
authoring workflow is being reconsidered; its decoration behavior remains in
the Warpaint module and is configured through Settings.
