# Side tapping - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_tap_cycle_mach4`  
**Cycle files:** `side_tap_cycle_mach4`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 43. [All manuals](../../library/manuals.md)

## What the machine does

Taps into the side with a live tool. The tap feeds in to X, turns the other way and feeds back out to R.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Where the feed starts |
| P | Wait at the bottom, in seconds |
| L | Number of holes |
| F | Feed |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is taken as a place, and on a side hole as a diameter, because every example in the manual uses it that way. Its list of words says it is a distance, as a radius.
- P is a wait in seconds.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z-10.
G88 X30. R44. P0.5 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G88` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
