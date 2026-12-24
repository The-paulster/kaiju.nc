# Sense

[Back to KAIJU Codex](README.md)

Sense presents program context at the editor cursor. It combines motion and macro hovers, `N` label and `GOTO` references, tool-range markers, and a status-bar readout of the active modal state. Motion and macro values come from KAIJU's shared analysis and use the selected machine profile.

## Quick start

1. Open [the macros, Sense, Macro Hunter, and Alias example](../examples/06-macros-sense-hunter-and-alias.nc) in the G-code editor.
2. Hover `#120` on the `G01 X#120 Z#121 F#103` line to see how its value changes across the loop. Ctrl+Click the macro to jump to its named source; use Cmd+Click on macOS.
3. Hover the `G01` word to inspect the motion calculated for that line, or another code to see what it is. Move the cursor through setup, loop, and retract blocks to see the modal readout change in the left status bar.

## Motion hovers

Sense attaches motion hovers to explicit motion `G` words recognized by the active G-code profile, including `G00`, `G01`, `G02`, and `G03`. A line that continues a modal move without repeating its `G` word still contributes to program motion, but has no motion word to hover. The hover is calculated using preceding program state in execution order, following Trace through `GOTO`, `IF` and `WHILE`, including position, feed mode, spindle mode, and the selected machine profile.

A line that runs more than once shows its first occurrence, with the count (`1/8`). Click the arrows beside the count to step through the occurrences, or the count itself to open that line in [Macro Hunter](macro-hunter.md), which shows the same occurrence. The choice lasts until you edit the program. Stepping moves the caret to the word you hovered. A line Trace didn't reach is read top to bottom, and the hover says so.

The badge is the motion word in its editor colour, and each axis, feed and spindle value has the colour its word has in the editor. Colours you have changed are followed too.

| Field | Meaning |
| --- | --- |
| Start, End, Change | Resolved positions before and after the move, and the signed change, one row per axis. An axis the program hasn't set is left out, and C is shown when the move turns it. If the move starts and ends in different frames, as with `G53`, the headings name them. |
| Path length | Distance used for the move estimate. |
| Time | Time calculated for this move, not a measured machine time. |
| Angle | On a mill, the angle from each axis of the working plane (`G17`, `G18` or `G19`) when both move. The arrow shows the way the move goes, with the first axis to the right and the second up. Polar interpolation (`G12.1` or your profile's code) is shown this way too, with C as the second axis (Y on a Haas lathe), and so is a lathe move along Y. |
| Ramp | The angle out of the working plane when the tool axis moves as well, also on a helix, and whether it goes up or down. |
| Taper | On a lathe, the angle from Z and from X when both move, measured as cut: a diameter X counts as its radius. The arrow has Z to the right and X up. A rapid calls it *Angle*. |
| Arc direction, plane, center, radius, sweep | Arc geometry when the corresponding values can be resolved. The center is in the plane of the arc. *Circle length* is added when it differs from the path, as on a helix. |
| Feed, Spindle, RPM used | Available feed and spindle state. A rapid has no feed. A CSS move shows the RPM range used for the estimate. |

Warnings come first, under the heading. If an arc can't be drawn as programmed, the warning says it is shown as a straight line. Unresolved expressions or missing position and cutting data can limit which fields are available. The rapid rate, CSS surface-speed unit, and sampling settings affect estimates; the [Chronoblade guide](chronoblade.md) covers program-level timing.

## Code definitions

Hover any other `G` or `M` code to see what it is on this machine, such as `G40` *Cutter radius compensation cancel*, with a link to its Codex page if it has one. The name is the one you gave it [on the machine page](machine-mode.md#g-code-bindings), if you gave it one. A code the machine doesn't have shows nothing.

## Macro hovers and source navigation

Hovering a numbered macro such as `#120` or a KAIJU Alias name such as `#current_x` shows the macro's name and source, and its value at the hovered source line. Sense prefers the first Alias-style naming source when one exists; otherwise it uses the first assignment found in the document. The source block is shown in the hover, and Ctrl+Click (Cmd+Click on macOS) navigates to that source.

When passive Trace has executed the hovered line once, Sense shows its resolved value. When a loop executes that source line repeatedly, the hover shows the value at the chosen occurrence, with the same arrows as a motion hover. Below it, each box pairs an occurrence's number with its value; click a number to choose that occurrence. Up to ten are all shown. With more, the boxes are the five around the chosen occurrence and the last five. If the macro has no value on some occurrences, the values are listed without numbers. As in Macro Hunter, a value is green where it went up from the one before and red where it went down. These values describe executions of that line, so a macro on a loop body can have several values even though it appears only once in the editor. [Macro Hunter](macro-hunter.md) provides the complete per-occurrence state.

If Trace is still running, Sense can display a statically evaluated value with a `Trace running` note. If the line has no executed value, it reports that condition and uses a static value when one is available. A macro the program sets some other way, as a `G65` argument, a system variable such as `#5041` or a computed address (`#[100+9]=12.`), shows its value without a source. One that nothing sets receives a `No definition found above or in document` hover, also where Trace had to assume 0. These conditions indicate limits of the available analysis; the hover does not prove that a controller will resolve the expression.

## Calls

Ctrl+Click (Cmd+Click on macOS) `M98 P1000`, or a `G65`, `G66` or `G66.1` call, to go to
`O1000`: in the same file, or in the first file KAIJU finds it in, [where Trace
looks](subprograms.md#where-kaiju-looks). `M98 H21`, `M98 P1000 H21` and a machine's
`M97 P21` go to the N block. Hold Ctrl to see the first lines without going there.

The link is on the code and its `P`, `H` or `Q`. Arguments aren't part of it, so a macro
there still goes to its own source. A call whose number is a macro or a sum, such as
`M98 P#100`, has no link.

## `N` labels and `GOTO` references

Sense places an inline `↩ 2 refs` style marker after an `N` label when two `GOTO` statements target it. Hovering the label lists the referring source lines, one per row. Hovering a matching `GOTO` shows its target line, and Ctrl+Click (Cmd+Click on macOS) navigates to the `N` label. Selecting or hovering a reference temporarily highlights the related line in amber; selecting a label highlights its incoming references.

```gcode
#110 = 0
#111 = 2
G21 G90
N100 (PASS START)
IF [#110 GE #111] GOTO 200
#110 = #110 + 1
G01 X[#110 * 5.] F200.
GOTO 100
N200 (RETRACT)
G00 Z5.000
M30
```

Here `N100` has one incoming reference from `GOTO 100`, while `N200` has one from the conditional `GOTO 200`. Sense resolves literal numbered targets; a missing target has no navigation destination. In a file with several programs, a `GOTO` only goes to a label of its own program, as in Trace. If duplicate `N` labels in that program make a target ambiguous, navigation uses the first one. When an edit removes a duplicate target and leaves one destination, Sense can issue a `Fork eliminated` notice with the origin and target lines. [Alert](alerts.md) covers static label diagnostics, including missing and duplicate labels.

## Tool-range markers

KAIJU marks the lines belonging to each tool range with a consistent colour in the editor gutter. The colours follow tool identity across the program, helping relate distant blocks to the same tool. These markers are controlled by `kaijuNC.syntax.toolDecorations.enabled`; [Syntax](syntax.md) describes the editor's other colour categories.

## Outline

VS Code's **Outline**, in the Explorer, lists the program's tools with their N codes
under them. Click one to go to it. **Ctrl+Shift+O** (Cmd+Shift+O on macOS) searches the
same list.

An N line just before a tool change belongs to the new tool. In a program that
numbers every line, only N lines that are a `GOTO` target, start a tool, stand
alone or have a comment are used.

## Sticky tool and N code

Turn on **Sticky tool and N code** in KAIJU Settings
(`kaijuNC.sense.stickySections.enabled`, off by default) to keep the tool and N
code you're in pinned above the program while you scroll. It uses VS Code's
Sticky Scroll, so **Editor > Sticky Scroll** must be on too, as it is by default.
The lines are the ones in the outline.

## Cursor modal status

The **left-side** status-bar readout follows the caret and shows modal codes active at that source line, for the same occurrence as the motion hover. Its tooltip lists every active code with its meaning, and has the same arrows and count when the line runs more than once. In verbose mode it includes descriptions, for example `G00 (Rapid)` and `M08 (Flood coolant)`; compact mode shows codes only. The machine-profile indicator on the right side of the status bar shows the selected or inferred machine configuration.

On a lathe that uses its C axis or a live tool, the first entry is [the current mode](mill-turn.md#the-current-mode): Turning, Live tool, C-axis, Polar or Cylinder.

Every code follows the machine's own bindings (**Controls** and **Cycles** on the machine page); a code the machine doesn't have isn't shown. Rotation, scaling, mirror image, polar coordinates, polar and cylindrical interpolation, C-axis mode, the live tool and modal macro calls are shown while they're on. A canned cycle is shown while it's active; after `G80` the motion mode before it is shown again.

To change a label, type it under **Name** beside the code, on the machine page's **Controls** and **Cycles** tabs. The names belong to that machine, and G-code interpretation doesn't change. The older `kaijuNC.sense.modalNames` setting still names codes the machine has no name for, on every machine:

```json
{
  "kaijuNC.sense.modalNames": {
    "G00": "Positioning"
  }
}
```

## Settings

| Setting | Effect |
| --- | --- |
| `kaijuNC.sense.enabled` | Enables motion hovers and the cursor modal readout. |
| `kaijuNC.sense.labelReferences.enabled` | Enables inline label references, label and `GOTO` hovers, related highlights, and target navigation. |
| `kaijuNC.sense.statusBarVerbose` | Shows short names beside modal codes in the left status bar, such as `G54 (WCS 1)`. Its tooltip gives the full names. |
| `kaijuNC.sense.statusBarSyntaxColors` | Colours the modal codes by category in the left status bar. |
| `kaijuNC.sense.modalNames` | Names for codes the machine has no name of its own for. |
| `kaijuNC.sense.rapidRate` | Sets the rate assumed for rapid-move time estimates, in program units per minute. |
| `kaijuNC.sense.cssSurfaceSpeedUnit` | Sets the unit of `G96 S`: `program` (ft/min in a `G20` program, otherwise m/min), `mPerMin` or `sfm`. |
| `kaijuNC.sense.samples` | Sets the sampling count for path and CSS/RPM-limit estimates. |
| `kaijuNC.sense.syntaxColoredHoverValues` | Colours the values in Sense tooltips like the same words in the editor (on by default). Off keeps the layout without those colours. |

The active Machine Mode and G-code profile determine motion interpretation and X-axis semantics. Sense-specific display settings change the presentation or estimate inputs; they do not replace that profile selection.
