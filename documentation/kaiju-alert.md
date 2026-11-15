# KAIJU Alert

**Sources:** `src/kaijuAlert/`

## Responsibility

KAIJU Alert produces editor diagnostics for suspicious G-code and exposes the
feature's configuration reads. It owns diagnostic construction, severity,
messages, refresh lifecycle, and false-positive avoidance.

## Connections

- Uses `MetaTextRanges` to exclude comments and angle-bracket text before
  scanning.
- Uses `MetaExecutionTrace`'s structural conditional matcher for unmatched
  `IF THEN` / `ELSE` / `ENDIF` diagnostics; it does not duplicate that parser.
- Consults Alias state/options where alias-aware diagnostics need that context.
- Consumes `MetaMotionEngine`'s one-pass document arc geometry validation for
  explicit `G2`/`G3` diagnostics, using the active program's machine profile X
  radius/diameter mode.
- Uses the active program's shared G-code dialect through `MetaMotionEngine`;
  Alert does not maintain controller-code mappings.
- Is activated by the Extension Host; Quick Toggles can change one of its
  settings but do not create Alert diagnostics.

## Boundary

The default-on `rapidFeed.enabled` caution highlights each F word on a block
containing an explicit literal rapid command (normally G0/G00). It uses Warning
severity and asks whether a feed move was intended; setting a feed rate on a
rapid block can be intentional. Shared word scanning and profile-aware motion
lookup keep comments, angle-bracket text, macro names, and expression G values
out of the check. Macro/expression F values are included. It does not track
inherited rapid mode from earlier blocks. Disable it with
`kaijuNC.alerts.rapidFeed.enabled` when that programming style is intentional.

The default-off `unboundGCodes.enabled` warning, when enabled, marks literal G words absent
from the selected G-code profile's active Mill/Lathe binding table, obtained
through `MetaMachineMode`. Alert consumes `MetaMotionEngine.parseWords` after
shared protected-text masking. It skips macro/expression G values, comments,
angle brackets, and macro names. Numeric spellings such as G01 and G1 match
the same binding. Companion-word requirements do not change table membership;
M codes are outside this check. A missing binding is a profile configuration
finding, not a statement that the controller rejects the code. Quick Toggles
exposes **Unbound G-code Alerts: On/Off** in the editor context menu.

Alert passes the active machine profile's C-axis wrapping/reset settings from
`MetaMachineMode` into shared motion validation, keeping its modal context
consistent with Sense, Vision, and Chronoblade.
Shared derived startup and motion options also enter the validation context;
Alert adds no machine-specific parsing or new travel-limit diagnostics.

Alert flags issues; it does not format, edit, interpret motion, or resolve
macros beyond the narrowly required diagnostic context. Keep diagnostics
optional when they could be controller- or shop-style dependent, and test both
positive cases and near-miss false positives.

The `illegalArcs.enabled` alert reports only definite geometry errors: missing
or conflicting arc definitions, impossible `R` geometry, and centre-offset
radius mismatches. `illegalArcs.tolerance` controls the permitted radius
difference in program units and defaults to `0.001`, preventing routine
rounding noise from becoming an error. It deliberately does not claim a
controller-specific arc format is illegal when the active profile lacks that
controller convention.
