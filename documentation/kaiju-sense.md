# KAIJU Sense

**Sources:** `src/kaijuSense/`

## Responsibility

Shared machine work-offset defaults and program overrides also reach motion
hover calculations through `motionOptions`; frame changes and G53 use the
shared Motion Engine's rebased physical travel.

Sense is the live editor-assistance module. It coordinates motion hovers, macro
hovers, N-label/GOTO and call navigation, highlights,
fork-resolution notices, and the left-side cursor-state status bar. Its
`options.js` centralizes Sense configuration and derived machine defaults.
The adjacent right-side configuration indicator shows the active machine
profile and effective G-code profile by name. Machine Mode owns that indicator;
Sense owns the cursor modal strip.
A machine's `codeNames` (the Name beside each code on the machine page) replace the
bar's labels without changing their modal meaning; `kaijuNC.sense.modalNames` does where
the machine has no name. The default labels
come from Meta and are selected for the active program's saved mill or lathe
machine mode, or the global fallback when it has not been assigned one.

## Canned cycles

Cycle names and authored words come from the selected dialect bindings. Lathe G70-G76 are for their own block, so they aren't on the bar. Motion hovers after a cycle use the shared cycle completion position. Basic drilling expansion and schematic marker support are defined in [Canned cycles](canned-cycles.md).

## Connections

- Motion hover and cursor modal status consume `MetaMotionEngine`.
- Macro hover consumes `MetaMacroEngine` and the passive `MetaExecutionTrace`
  history.
- Call navigation consumes `MetaSubprograms.findCallAt`, and N labels
  `findPrograms` and `createLabelReader`: each program of a file has its own N numbers, as
  in Trace.
- Text scans use `MetaTextRanges`, and leave out `;` comments on machines that have
  them (`getSemicolonMode`).
- Machine-profile defaults come from `MetaMachineMode`.
- Modal meanings come from the active program's shared `MetaGCodeDialect`
  profile, keeping cursor status and motion hovers aligned with reports.
- Every code on the bar is one of the machine's bindings; none is fixed. Modes that are
  off by default (polar interpolation, C-axis mode, rotation, scaling, mirror, polar
  coordinates, modal macro calls) are on it only while they're on. A cycle is shown while
  it's active, and the motion mode again after its cancel code.
- When active, lathe polar interpolation appears in the cursor modal strip as
  `G12.1 (Polar interpolation on)` until its dialect-owned cancel command.
- The mode a lathe is cutting in comes first on the bar (key `machiningMode`, no operation)
  when Meta names one. Cylindrical interpolation and the live tool have their own entries
  while they're on.
- Profile-bound `M45` appears as `M45 (C-axis mode on)` until `M46` cancels
  that mode. Polar interpolation and C-axis engagement have separate entries.
- A G or M word without a motion hover gets its definition: its name on this machine and,
  when its operation has a `codexTopic`, a link that runs `kaijuNC.codex`. M codes with no
  row in the bindings come from `MetaGCodeDialect.FIXED_CODES`.
- Hovered words are found and resolved through `MetaMotionEngine` (`readCodeWords`, so a
  call's arguments aren't taken for codes, and `getMotionCodeForGCode`); Sense does not use a literal
  `G0`-through-`G3` recognizer.

## Tooltips

`hoverCard.js` is the one place that decides how Sense tooltips look: motion,
macro, N-label and GOTO hovers, line-highlight messages and the cursor-status
tooltip. The module that owns a tooltip decides what it says and calls the card
for badges, chips, coloured numbers, tables and labelled facts; nothing else
writes tooltip HTML.

- Colours are the editor's own G-code syntax colours: the manifest's defaults
  with the user's `editor.tokenColorCustomizations` over them, shifted only as
  far as needed for a 4.5:1 contrast on a dark or light hover. Status colours
  (dim, warning, info, increased, decreased) are VS Code theme colours.
  `kaijuNC.sense.syntaxColoredHoverValues` turns the syntax colours off and keeps
  the layout.
- The card has no background of its own: it sits on VS Code's hover
  (`editorHoverWidget.background`, with its 1 px `editorHoverWidget.border`),
  since hover HTML can't style the frame's padding or border.
- Angles come from `geometry.angles` in the Motion Engine's estimate: `plane` (the
  angle from each axis of the working plane, or none unless both move), `ramp` (out
  of that plane) and `turning` (a lathe's Z-X plane). Sense words them as Angle,
  Taper and Ramp, and names polar interpolation's second axis C (Y on a Haas lathe).
- VS Code sanitises hover HTML. Only a `<span>` may have a style, in the order
  `color:…;background-color:…;display:inline-block;border-radius:…;`; anything else
  loses its whole style. `test/sense-tooltips.test.js` checks every tooltip against those rules.
- VS Code caps a hover at about 250 px. Warnings come first and facts are packed
  two to a row, so a full arc fits.
- The header of a line that runs more than once has a stepper, `‹ 1/12 ›`. Its
  links run only the two internal commands registered in `occurrence.js`, and a
  definition's link only `kaijuNC.codex`; a hover is trusted with no others: one chooses an occurrence, the other opens Macro
  Hunter on the line. A hover is static, so after a choice the command moves the
  caret to the hovered word and shows the hover again; VS Code refreshes the status
  tooltip itself. A choice carries the document version and does nothing after an edit.
- Program text (comments, macro names, source lines) goes through `escapeHtml`,
  or `makeCodeFence` to be coloured by the editor's grammar.

## Boundary

Without applied machine settings, the feature retains its own rapid-rate
setting and uses Generic Machine's rate as the fallback. The removed
Chronoblade rapid-rate setting is no longer read.

Applied machine profiles provide shared rapid-rate and C-axis wrapping/reset
settings through `MetaMachineMode`, alongside machine type and G-code bindings.
Sense passes these settings to `MetaMotionEngine` for its hovers and modal state.
It also consumes shared derived axis rapid rates, C travel/feed rules, spindle
caps, CSS units, and startup modes. Default modal labels use the selected
G-code profile's spelling; explicit program modes override startup defaults.

`stickySections.js` always gives VS Code the program's tools and N codes as document
symbols, which fill Outline, the breadcrumbs and Go to Symbol. VS Code would also pin
them in Sticky Scroll, so `package.json` sets `editor.stickyScroll.defaultModel` to
`foldingProviderModel` for G-code, which is what VS Code uses without an outline.
`kaijuNC.sense.stickySections.enabled` (default off, window-scoped) writes `outlineModel`
there, in the user's or workspace's settings, and takes it out again. An N line just before a
tool call is that tool's child although its range starts above the tool's, so
Sticky Scroll shows the tool, then the N code.

Sense presents context at the cursor. It does not own shared motion or macro
interpretation, tool-range calculation, Alias editing, or static diagnostics.
Its **Macro Hunter** Explorer-side view is opened from the editor-title macro
button or the KAIJU Macro Hunter command. The section is listed only while a
G-code editor is visible (context key `kaijuNC.macroHistory.available`, kept
by `macroHistory.js`). When unpinned, it follows the
active editor caret; Pin freezes the selected source line until Unpin is used.
For a repeatedly executed source line, a compact occurrence selector chooses
the complete resolved macro state after each occurrence; selecting a macro
opens its all-occurrence history. The main table orders Macro, Value, Change
(since the previously executed line; value colours compare with the previous
occurrence), and Name at their natural widths and horizontally scrolls instead of clipping. The
table is not height-capped, so the sidebar continues through its rows rather
than leaving unused panel space. Its horizontal scrollbar stays immediately
beneath the toolbar while the macro rows scroll. The occurrence selector also supports mouse-wheel stepping. It builds this richer snapshot only while the
view is visible, through `MetaExecutionTrace` playback deltas and checkpoints;
ordinary passive Trace stays compact. The snapshot is kept until an edit, or until
Trace has run again with a different result (a setting, the machine or a called file
changed). The pinned line moves with lines added or removed above it. Macros sort
with the most recently read
or assigned value at the selected occurrence first. Compared with the preceding
occurrence, increased values are green and decreased values are red.
Macro hovers present the first Alias-style source when available, otherwise the
first static assignment, and the resolved value at the hovered line. For looped
execution, that is the value at the chosen occurrence, above each occurrence's
number boxed with its value: all up to ten, otherwise the five around the chosen
one and the last five. Values between the five Trace records at each end come from
`MetaMotionEngine.getMacroValueAtLine`. Values aren't numbered when some occurrences
left the macro without one. Ctrl/Cmd-clicking a macro in the editor navigates to that
same Alias-priority source line.
Custom modal names are a Sense presentation preference: they apply only to the
Sense status bar, while Meta remains the owner of modal detection and defaults.
The verbose bar shows each entry's `shortLabel` (`G54 (WCS 1)`); its tooltip and
the code hovers show the full `label` (`Work coordinate system 1`). A name given
on the machine or in `kaijuNC.sense.modalNames` replaces both.
A machine's own grouped commands (`nonMotionCodeLabels`, such as M80 *Open door*
and M81 *Close door* in *Door*) come from the engine as entries with a `command`
field, after the dialect's groups. Their name is the machine's, so
`kaijuNC.sense.modalNames` doesn't replace it. The hover on a listed code shows
its name (`commandName` from `readCodeWords`), then a `modalNames` name, then
*Machine command*.
`nLabels.js` keeps one label/reference index per document version and semicolon
mode, divided by program; caret moves only refresh highlights. An edit rebuilds it
once, 100 ms after the last key. `fork.js` compares the same index before and after
an edit, 1 s after the last key, so a label being typed isn't taken for another.
Hover highlights are drawn in every visible editor of the document.

Keep its subfeatures separate: N-label navigation is `nLabels.js`; Ctrl+Click on a
call is `calls.js`; ambiguous
fork notifications are `fork.js`; macro hovers are `macro.js`; macro history is
`macroHistory.js`; occurrence choice is `occurrence.js`; motion hovers are `hover.js`; cursor status is `statusBar.js`; tooltip
appearance is `hoverCard.js`.

Cursor status and motion hovers follow Trace's executed path. `occurrence.js`
picks the occurrence: the first, or the one chosen for that line in a tooltip,
Macro Hunter or Vision (remembered per line until the document is edited). An open
Macro Hunter follows a choice made elsewhere, and Vision marks the chosen run. It passes `{ path, step, readStep }` to
the Motion Engine, and returns the occurrence, the count and the note shown in the
hover and status tooltip. Lines Trace didn't reach, every line
while Trace isn't ready, and moves the chosen occurrence skips are read in
source order and say so. Walks behind long loops run in slices through
`advancePathWalk`.

Source-order reads use `MetaMotionEngine.getModalStateAtLine` and
`estimateMotionAtLine`, which keep a walk snapshot every 500 lines per document
version, so moving the cursor costs only the lines in between. The status bar
reports each edit's first changed line through `noteDocumentEdit`, which keeps
the snapshots above it, and waits 120 ms after typing before refreshing. While a
walk runs, the bar keeps its text, or is hidden when that text is another document's.

Unavailable selected profiles expose a shared profile error. Machine-derived
analysis is suppressed until repaired; Alert reports the reason, the configuration
status opens Profiles, and reports present a repair state instead of fallback results.
