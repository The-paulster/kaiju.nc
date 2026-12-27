# Safety alerts

[Back to KAIJU Codex](README.md)

KAIJU Alert checks the executed G-code against the current machine profile.
Warnings appear in the editor and in VS Code's Problems panel. Right-click a
G-code file, open **KAIJU Machine → KAIJU Machine Profile**, and select
**Safety**. Enter the limits your machine and setup require, enable the checks
you want, and choose **Save machines**.

To see every check without changing your machine, open the
[safety alerts example](../examples/08-safety-alerts.nc). It brings its own
lathe with Safety limits, shown in the bottom bar while the file is open. Each
section has one warning and a note on how to fix it.

**KAIJU Quick Toggles → Safety Alerts** is on by default. It pauses or resumes
all configured Safety checks together and keeps the saved limits and individual
switches. Blank numeric limits leave their checks inactive, and the CSS limit
and stopped-spindle switches start off.

## Tool change Z

Enter **Minimum Z**, **Maximum Z**, or both in program units
([inch programs](machine-mode.md#inch-programs) convert them from mm). Both bounds are
inclusive. A minimum of `100` flags changes below Z100. A minimum of `150`
and a maximum of `200` flags changes outside that range.

On a mill, KAIJU checks Z at `M6`, after any move on that block. On a lathe, it
checks Z before the move when a `T` word selects a different turret station.
An offset-only change, such as `T0101` to `T0111`, isn't a tool change.

**Check Z in** chooses what Z is measured from:

| Choice | Z is measured | Use it when |
| --- | --- | --- |
| **Active work coordinates** (default) | In the work offset in use at each tool change | Each part's own Z zero is what the tool must clear |
| **G54** to **G59** | Always in that one offset, whichever is in use | One offset is your reference, such as a part on G54, even when the program changes tools in another |
| **Machine coordinates (G53)** | From machine zero | The limit is a fixed height on the machine |

If your programs only use G54, **Active work coordinates** and **G54** behave
the same. They differ when a program switches offsets. With **G54** chosen,
`G54 G00 Z50.` followed by `G55` and a tool change is still checked as Z50:
the tool hasn't moved since it reached Z50 in G54.

KAIJU skips the check at a tool change when it can't tell where Z is in the
chosen frame. Z reached in a different frame, such as by `G53` or `G28`, or in
`G55` when **G54** is chosen, needs both frames' Z offsets. They come
from the machine's **Offsets** tab or from the program (`G10`, `#5223`). An
offset changed after the move only counts if it was known before. Extended work
offsets such as `G54.1 P1` are never known.

## Maximum cutting feed

Set one limit in **mm/min** or **in/min**. KAIJU uses the active feed mode and
converts the result to the units selected for the limit. A program without `G20` or `G21`
is read in the limit's units.

| Feed mode | What KAIJU checks |
| --- | --- |
| Feed per minute | The programmed feed per minute. |
| Feed per revolution | Feed per revolution multiplied by the effective spindle RPM. For example, 0.25 mm/rev at 2,400 RPM is 600 mm/min. In CSS, KAIJU uses the highest estimated feed along the move. |
| Inverse time | Move distance multiplied by the block's `F` value when the move distance is known. For example, a 20 mm move with `F30` takes two seconds and averages 600 mm/min. |

## Spindle warning RPM

In fixed-RPM mode, commonly `G97`, Alert checks the programmed RPM request
before any cap is applied. `G97` without `S` keeps the speed the surface speed had reached. In constant surface speed (CSS), commonly `G96`,
it checks the estimated peak RPM after the applicable caps. A CSS speed that
stays above the threshold over several moves is flagged once, on the move where
it goes over, and again only after it drops back or a new speed is programmed.
Use **Spindle warning RPM** for the warning threshold. **Maximum spindle RPM** on the
**Machine** tab is the machine cap used in estimates.

## Programmed RPM limit in CSS

Enable **Require a programmed RPM limit while running in constant surface
speed** to flag a lathe program that commands the main spindle to run in CSS
without an active positive RPM limit. This can appear on a rapid approach before
the first cut. The warning names the code from your machine's bindings, such as
`G50` on a profile where `G50 S…` sets the limit. The configured machine
RPM cap still applies to estimates.

## Spindle stopped on a cutting move

Enable the check separately for the **Mill spindle**, **Lathe main spindle**,
or **Live tool**, as supported by the profile. Alert flags the first qualifying
cutting move after a spindle stop. On a mill, `M6` stops the spindle too, unless `M3` or `M4` is
on the same line. In a complete program, it can also flag a
cut before the first spindle start. A standalone subprogram can inherit spindle
state from its caller. On a mill-turn, a live tool cut uses the live tool's
state, so the main spindle may be stationary. Once the live tool is stopped and
the C axis is off, a cut is the main spindle's again. The check skips rapids and probing, and
`G84`/`G74` tapping after `M29` (rigid tapping), which starts the spindle itself. So does `G84` on
a Haas mill.

A cut in feed per revolution with the spindle stopped has its own
[alert](alerts.md#feed-per-revolution-with-the-spindle-stopped), which is on without setting
anything here. A move that both checks find gets one warning.

[Your machine](machine-mode.md) · [Quick Toggles](quick-toggles.md) · [Alerts](alerts.md)
