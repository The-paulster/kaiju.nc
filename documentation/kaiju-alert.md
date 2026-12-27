# KAIJU Alert

**Sources:** `src/kaijuAlert/`

## Responsibility

KAIJU Alert produces editor diagnostics for suspicious G-code and exposes the
feature's configuration reads. It owns diagnostic construction, severity,
messages, refresh lifecycle, and false-positive avoidance.

**Refresh timing.** Alert never analyses on every keystroke. After an edit it
runs a quick pass 250 ms after typing pauses (skipped above 20,000 lines) and
the full pass, including undefined-alias checks, 900 ms after the last edit.
Opening or switching to a document, changing its language, settings and machine
changes refresh immediately. Edits with no text change (such as saving) don't trigger a pass.

Delimiter checks count depth: each unclosed `(`/`[` and each `)`/`]` without an
opener is a warning at that character. Comment text and `<...>` hide brackets;
balanced nested comments are left to the multiple-parenthesis check.

A number typed with the letter O for a zero (`Z-2O.`, `GO1`) is an error (`letterO`), found by
`MetaMotionEngine.findLetterOs`; that word gets no missing-decimal warning as well.

A change between `G20` and `G21` after the first position gets one warning (`unitSwitch`),
from `createMotionCheck`, under the *not simulated* setting.

The text `DPRNT[...]` and `BPRNT[...]` print is skipped by the bracket, operator and
decimal checks. The decimal check also reads words packed against the one before
(`G0X100Y20`), and passes over zeros. Where `;` starts a comment, the line, `GOTO`, loop and macro checks
skip the text after it.

## Connections

- Consumes `MetaMacroInspection.inspectOrphanMacros` for static undefined uses,
  using Orphan Killer's owner-provided ignored-macro options. It does not scan
  macro relationships separately from the report.
- Uses `MetaTextRanges` to exclude comments and angle-bracket text before
  scanning.
- Uses `MetaSubprograms` for N labels (`createLabelReader`, `buildLabelMap`), so the
  duplicate, order and missing `GOTO` target checks agree with Trace on what a label is.
  The duplicate and order checks also read the blocks after a `;`.
- Uses `MetaExecutionTrace`'s structural conditional matcher for unmatched
  `IF THEN` / `ELSE` / `ENDIF` diagnostics; it does not duplicate that parser.
  The matcher accepts optional-block `/` and `/1` through `/9` prefixes on
  conditional delimiters, avoiding false unmatched-ENDIF findings.
- Pairs `DO` and `END` in each program on its own. A `DO` can stand without `WHILE`. An `END`
  that closes a loop while one inside it is still open is an error on that `END`, unless
  the loop inside has no `END` at all, which has its own error.
- Consults Alias state/options where alias-aware diagnostics need that context.
- Runs `MetaMotionEngine.createMotionCheck` (arcs, missing feed, unapplied corners, machine safety and a feed per revolution on a stopped spindle) as an
  observer of `MetaExecutionTrace`'s passive trace (`addTraceObserver`), using
  the active machine's X radius/diameter mode. There is no second trace or
  source-order pass. Findings are published when the trace finishes, in their
  own diagnostic collection; a settings or machine change the motion checks use
  starts a new trace (`getTraceCheckSignature`). The same observer reports the
  GOTO or call that blocked the trace (`blockedGoto`, `blockedCall`), unless the
  static check already flags that line; a block in another file is reported on its call.
  So are the motion checks' findings in a called file, one for each of its lines, and an
  `IF` without its `ENDIF` there (`openCondition`). They start with the file and line.
  With `notSimulated.enabled` it also warns once per macro program Trace skipped
  (`skippedCall`); calls have no static not-simulated note.
  It is a warning rather than an error when the line reads an assumed zero.
  Lines that don't execute (an untaken branch, after M30, after a trace stop)
  are not checked. Unknown macros stay unresolved, but the
  branch taken follows Trace's assumed zeros.
- Uses the active program's shared G-code dialect through `MetaMotionEngine`;
  Alert does not maintain controller-code mappings.
- Is activated by the Extension Host; Quick Toggles can change one of its
  settings but do not create Alert diagnostics.

## Boundary

The default-on `orphanAlerts.enabled` caution marks only the first occurrence
of each macro used without an assignment, an Alias declaration or a header
default (`(#100 [@3.000])`) in the file.
It is a yellow Warning, not a claim that the macro is unset at runtime: a caller or controller
may supply it. The message explains both off switches. Unused assignments do
not produce this caution. It shares Orphan Killer's alias handling, protected
text exclusions, and ignored ranges (default `1001-`); it performs no execution
order or cross-file analysis.

The default-on `usableMacros.enabled` caution (`unlistedMacro`) marks the first use of
each macro outside the machine's `usableMacros`, read or set, and counts its other
lines. `MetaMacroInspection.inspectUnlistedMacros` finds the ones the program names.
The trace observer adds those only an indirect `#[...]` reached, from the trace's
macro histories, unless that line also reads an assumed macro. It underlines the one
`#[...]` that can be that macro, or the whole code when several can. `#0` is exempt, other
files' lines aren't checked, and an empty list checks nothing.

`kaijuNC.alerts.orphanAlerts.enabled` supplies the default. Alert's `state.js`
owns Boolean URI-keyed overrides in workspace state; `getOrphanAlertsEnabled`
resolves the effective value. Quick Toggles uses `setOrphanAlertOverride` and
the change event to refresh diagnostics and menu state immediately, without
notifications. Overrides survive closing files and restarting the workspace.
An explicit file choice takes precedence over later Settings default changes.
Removing an override through the state API restores inheritance. Alert refreshes
when the shared ignored-macro setting changes as well.

The default-on `rapidFeed.enabled` caution highlights each F word on a block
containing an explicit literal rapid command (normally G0/G00). It uses Warning
severity and asks whether a feed move was intended; setting a feed rate on a
rapid block can be intentional. Shared word scanning and profile-aware motion
lookup keep comments, angle-bracket text, macro names, and expression G values
out of the check. Macro/expression F values are included. It does not track
inherited rapid mode from earlier blocks. Disable it with
`kaijuNC.alerts.rapidFeed.enabled` when that programming style is intentional.

The default-on `missingFeed.enabled` caution marks the first feed move
(G1/G2/G3 with motion, or a canned-cycle hole) made before any F word, and a
feed move under `F0`, in execution order. Alert reads no modal state itself.
An F the engine can't resolve (`F#1` set by a caller) counts as set,
and a program that ends in M99 without M30/M02 (a subprogram) is skipped.
Only the first such move is marked until an F word runs, and a looped line is
marked once. Under inverse time the engine keeps no F past its block, so each feed move
without one after another F is marked, and the first after inverse time ends; the finding's
`inverseTime` picks those messages.

The `notSimulated` note on a recognised block is a Hint: its message shows on
hover with only faint dots under the word, no squiggle, and it stays out of the
Problems panel. The `machineCommandMotion` and `skippedCall` findings remain warnings.

A machine's `nonMotionCodes` are never unbound. They get the `notSimulated` note,
and a motion code on a listed G-code's block gets the `machineCommandMotion`
warning, under the same setting.

The default-on `safety.enabled` setting gates all checks in the machine profile's
Safety tab. For tool change Z, the engine checks a mill
after the M6 block's move and a lathe before a change of turret station, in the
frame `toolChangeZFrame` names (the active work offset, one of G54-G59, or machine coordinates), and skips Z the engine can't place there. Alert formats the
reported bounds, measured feed/RPM, programmed limit word, or spindle identity as
warnings. The Safety Alerts quick toggle leaves the per-profile fields in place.
A tapping cycle under `M29` (rigid tapping) drives the spindle itself, so it isn't
checked for a stopped spindle until `G80` or a motion code.

The default-on `stoppedFeed.enabled` caution marks a thread or a feed per revolution made with
its spindle stopped, once for each stop. It is apart from the Safety tab because it is wrong on any
machine; a move the tab's stopped spindle check also finds gets only that warning. The program has to
choose feed per revolution itself: what the profile starts in isn't enough, since a program for another
G-code system changes it with a code this one doesn't know. It stays quiet after a code
KAIJU doesn't know beside an S (`mayRun`), which can start a sub-spindle; the tab's check doesn't.

The default-on `duplicateAddresses.enabled` caution marks the repeat when an
axis, arc, feed or spindle address (X Y Z U V W A B C I J K R F S) appears
twice in one block. Each `;` ends a block for this check and for the rapid feed and
motion code checks, and only one branch of a one-line `IF THEN ELSE` counts
(`splitBlocks`). G and M words can
repeat and are never flagged; macro calls (`G65`/`G66`, or a block the profile
binds as a call) are skipped because argument specification II repeats I, J
and K. Comma addresses (`,R`, `,C`) are separate words. A letter pre-scan
skips word parsing on the many lines with no repeated letter.

The default-off `unboundGCodes.enabled` warning, when enabled, marks literal G words absent
from the selected G-code profile's active Mill/Lathe binding table
(`MetaGCodeDialect.isGCodeBound`). The Motion Engine puts a note on every move with such a code. Alert consumes `MetaMotionEngine.parseWords` after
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
radius mismatches. Blocks that continue a modal `G02`/`G03` (axis words or
a centre, no motion code) are checked as arcs too (`getArcCheckMotionCode`), with the whole
block underlined. A `G02` on its own moves nothing and isn't checked. An arc from or to a
place only an unresolved macro gives isn't judged by its geometry: `createMotionCheck` keeps
the axes it can't place (`noteUnknownAxes`) until an absolute position, a `G28` or a machine
command gives them again. `R` together with `I`/`J`/`K` stays an error by the owner's
choice: controls disagree on which wins, so mixing them is treated as a mistake. `illegalArcs.tolerance` controls the permitted radius
difference in millimetres and defaults to `0.02` so
CAM rounding of centre offsets does not become an error. The
Motion Engine converts it to inches after G20 (`withProgramUnitArcTolerance`),
for drawing as well as checking; without G20 or G21 it is taken as millimetres. It deliberately does not claim a
controller-specific arc format is illegal when the active profile lacks that
controller convention.

Unavailable selected profiles expose a shared profile error. Machine-derived
analysis is suppressed until repaired; Alert reports the reason, the configuration
status opens Profiles, and reports present a repair state instead of fallback results.
