# Quick Toggles

[Back to KAIJU Codex](README.md)

Quick Toggles are settings you may want to switch while working on a program.
Right-click in a G-code file and open **KAIJU Quick Toggles**. Each one shows its
current state, and clicking it switches it.

| Toggle | Usually | When it's on |
| --- | --- | --- |
| **Block Delete** | Off | Blocks that start with `/` are skipped |
| **Out-of-Order N Alerts** | On | Alert marks an N number [lower than the one before it](alerts.md#out-of-order-n-sequence-number) |
| **Unbound G-code Alerts** | Off | Alert marks a G code the machine [has no function for](alerts.md#quick-start) |
| **Orphan alerts** | On | Alert marks a macro [used without being set](alerts.md#orphan-alerts) |
| **Tool Change Z Alerts** | On | Alert marks a [tool change run below the machine's lowest tool change Z](alerts.md#tool-change-too-low) |

## Block Delete

This is the control's block delete (block skip) switch. With it on, a block starting with
`/` is left out of Trace, Vision, Chronoblade, Decomposition, Sense and Alert's motion checks.
With it off, the block runs.

```gcode
G0 X0 Y0
/G1 X50. F200.
/2 M8
N30 /G1 Y50. F200.
G0 Z50.
```

On, only the first and last blocks run. `/` and `/1` to `/9` all follow the one
switch, and an N number may come before the slash. The N number stays, so a `GOTO` can
still go to it. The Trace status says `block delete` while it's on.

## What each one changes

- **Orphan alerts** changes the open file only, and KAIJU remembers it in this workspace.
  Files you haven't switched follow `kaijuNC.alerts.orphanAlerts.enabled`.
- **The others** change a setting, so they apply to every program that uses it. If the
  setting is saved for the workspace or folder, it's changed there; otherwise in your
  user settings.
- **Tool Change Z Alerts** does nothing until the machine has a **Lowest tool change Z**, on the
  machine page's **Machine** tab. Turning it on tells you if it hasn't.

| Toggle | Setting |
| --- | --- |
| **Block Delete** | `kaijuNC.machineProfiles.blockDelete` |
| **Out-of-Order N Alerts** | `kaijuNC.alerts.sequenceNumberOrder.enabled` |
| **Unbound G-code Alerts** | `kaijuNC.alerts.unboundGCodes.enabled` |
| **Orphan alerts** | `kaijuNC.alerts.orphanAlerts.enabled` |
| **Tool Change Z Alerts** | `kaijuNC.alerts.toolChangeZ.enabled` |

Every other alert and setting is in **KAIJU: Settings**.
