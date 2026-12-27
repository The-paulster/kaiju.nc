# Chronoblade

[Back to KAIJU Codex](README.md)

KAIJU Chronoblade estimates where a G-code program spends its cycle time. It
separates cutting, rapid travel, dwell, tool changes, and configured M-code
events, then shows the moves and assumptions behind the totals. The report
identifies sections with high estimated cost, including repeated work from
macro loops.

Chronoblade is an estimate, not a stopwatch or a machine simulation. Its
results depend on the program, the selected machine mode and G-code profile,
and timing values you provide for operations the code cannot measure.

## Quick start

1. Open a file recognized by VS Code as G-code. Choose the correct machine
   mode and G-code profile for that program.
2. Clear the editor selection to analyse the whole document, or select lines
   before opening Chronoblade to analyse that section. In Trace, a selected call
   includes the moves of its subprogram.
3. Run **KAIJU Chronoblade** from the editor context menu or Command Palette.
   The shortcut is **Ctrl+Alt+C** on Windows/Linux or **Cmd+Alt+C** on macOS.
4. Check the **Motion** selector, machine timings, summary cards, and report rows.

The report remembers whether it was opened for the whole document or a
selection. To change that scope, select the desired text in the source editor
and run Chronoblade again.

## Trace versus As written

**Motion: Trace** is the default. It uses the prepared execution path, so a
line executed three times in a loop contributes three moves and three timing
entries. Branches and jumps follow the path KAIJU resolved. Trace therefore
includes the repeated work of a program.

**Motion: As written** reads each authored line once. It is useful for
comparing the source with the expanded Trace, but it cannot represent the
total work done by a repeating loop. A saved As written choice stays with that
program until you change it.

For example:

```gcode
#100 = 0
G21 G90 G94
G00 X0. Y0.
WHILE [#100 LT 3] DO1
    #100 = #100 + 1
    G01 X[#100 * 10.] F300.
END1
M30
```

At 300 mm/min, the cutting part of this example compares as follows:

| Motion | Cutting moves analysed | Cut distance | Cutting time |
| --- | --- | ---: | ---: |
| Trace | X10, X20, X30 | 30 mm | 6 s |
| As written | Authored motion line once | 10 mm | 2 s |

The difference is the two additional executions of the loop body. If Trace
cannot be used, Chronoblade displays a warning and falls back to as-written
timing. If Trace had to assume zero for an unresolved macro, it warns about
that assumption, which affects the interpretation of the result.

## Report structure

The summary cards show **Total**, **Cutting**, **G0**, **Dwell**, **Tool**,
**Distance**, **Cut distance**, and **Other**. Total is the sum of timing rows
whose time is known; a row with unknown time cannot be included in it. The card
then reads **Known time**; hover it for the number untimed, and section times show `+ ?`. The
table identifies those incomplete contributions to the Total.

On a mill, a cut that turns a rotary axis (A, B or C) is timed the way FANUC and Mitsubishi do:
1° counts as 1 mm. `G1 A360. F500.` takes 43.2 s and has its own *rotary move* row. Together
with X, Y or Z it's part of that move's time. An angle repeated without a change adds nothing,
and in inverse time (`G93`) the block's `F` gives the time. Vision draws the turning once the machine's
[rotary axes](machine-mode.md#rotary-axes-on-a-mill) are set.

The time stays unknown for `G0` until the machine's rotary axes have a rapid rate, for an
arc that turns one as well, and on a Haas. There `F` is the speed at the part's surface, for the
diameter in Setting 34 or 79. To time those, set **Rotary feed interpretation** on the machine
page to **Scaled degrees** and enter diameter × 3.1416 ÷ 360: `0.8727` for 100 mm.

Each report row shows its code, start and end position, distance, feed,
spindle state, RPM used, its own time, and accumulated total. This lets you
trace a large number back to a specific move or event. The **Line** selector
changes how rows are identified: **Source** points to the original program,
while **Trace** gives each executed occurrence a unique execution-order
number. Changing the line display does not change the timing calculation.

`N` labels divide the table into sections. A label's **Time** is the estimate
for its own section; its **Total** is the accumulated estimate through that
section. Clicking a label collapses or expands its rows without changing any
totals. **Hide zero labels** removes zero-time sections without untimed operations from the display, and
**Trim zeros** shortens displayed decimal values while retaining G-code
decimal points.

**Group labels** folds consecutive repeats such as `N103 ×3` and repeated
sequences such as `N102 → N103 → N104 ×2`. The grouped row shows their combined
Time and the Total through the final section. Click it to inspect each original
occurrence and its rows. Grouping changes only the display and is saved for the
current program. Label comments appear beside their N numbers; long names
shorten with an ellipsis, and hovering shows the full sequence.

## Timing assumptions

The active machine profile supplies timing assumptions that the program text
does not specify. The report shows three base values read-only:

- **G0 rate** is the rapid-traverse rate, in mm/min or in/min if the machine profile says so,
  otherwise in program units per minute. It is used to estimate G0 motion time.
- **Tool swap** is the base number of seconds charged when the tool changes: at
  `M6` on a mill whose program uses it, otherwise at the `T` word.
- **Extra station** adds seconds for each turret station beyond an adjacent
  tool change. It matters when tool numbers move across multiple stations.

On a lathe, `T0` and another offset of the same tool, such as `T0102` or `T0100` after
`T0101`, only change the offset: the turret stays where it is and no time is added.

A dwell takes `X` or `U` in seconds, or `P` in milliseconds. A `P` written with a decimal
point, such as `G4 P2.`, is in seconds, as on Haas. A `P` from a macro is always read in
milliseconds.

For example, with Tool swap set to 4 seconds and Extra station to 0.5 seconds,
`T01` contributes 4 seconds as the first tool and a later change to `T03`
contributes 4.5 seconds. Those numbers are assumptions you can change to fit
your machine; they are not read from the controller.

The report shows the active **Machine** name. **Edit** opens that machine's
**Timing** tab for the source program, where rapid rates, tool timings, turret
settings, and custom M-code durations are configured. Duplicate Generic Machine
to create an editable machine and choose **Use for this program** to apply it.
To compare a different machine, apply its regular machine profile.

For example, assigning 3 seconds to `M05` in the machine profile adds an **Other**
event each time an executed `M05` appears. In Trace, an M-code inside a loop is
counted for every occurrence. Machine profile edits refresh an open report.
Separate Chronoblade timing presets and saved report timing overrides are no
longer used.

Feed mode and spindle state affect cutting estimates. For turning, Chronoblade
uses the active machine mode and G-code profile to interpret feed per minute,
feed per revolution, fixed RPM, and constant surface speed. Its CSS estimate
accounts for changing diameter and a programmed `G50 S` RPM limit when those
values are available. After the program stops the spindle, a move in feed per
revolution has no time, because the axis doesn't move. Rows with unknown time or RPM limit comparison with a
real cycle; acceleration, tool load, and shop process time can also change the
result.

## Live report updates

**Live** refreshes an open report after a successful update to the source
program's execution Trace. If the newest Trace is unusable, Chronoblade shows
a warning rather than treating it as a fresh result. **Motion: As written** doesn't
use Trace, so it refreshes after every edit. Rerunning Chronoblade after an edit also
regenerates the report. The toggles, collapsed labels and scroll position stay as you
left them.

## Guided example

For a guided report with a depth loop, tool change, arcs, and a dwell, open
[Vision and Chronoblade](../examples/04-vision-and-chronoblade.nc). Set **Mill**
and **FANUC / ISO**, clear the selection, and compare Trace with As written.
