# Side drilling, out after each peck - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_drill_cycle_mach4`  
**Cycle files:** `side_drill_cycle_mach4`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 41. [All manuals](../../library/manuals.md)

## What the machine does

The same as G83, but into the side with a live tool: X is the depth of the hole.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Where the feed starts |
| Q | Size of every peck, as a radius; without Q it drills in one go |
| P | Wait at the bottom, in seconds |
| L | Number of holes |
| F | Feed |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is taken as a place, and on a side hole as a diameter, because every example in the manual uses it that way. Its list of words says it is a distance, as a radius.
- Q is a radius.
- How far above the last depth the rapid move stops is **G83 peck clearance** in KAIJU's machine settings. The manual doesn't give it.
- P is a wait in seconds.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z-10.
G87 X20. R44. Q6. P0.5 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G87` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
