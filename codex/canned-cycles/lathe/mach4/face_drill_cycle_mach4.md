# Face drilling, out after each peck - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_drill_cycle_mach4`  
**Cycle files:** `face_drill_cycle_mach4`  
**KAIJU support:** Simulated

![Three stages of a G83 hole: each peck feeds down by Q, rapids back to R, then rapids down to just above the last depth.](peckDrilling.svg)

**Steps and makers:** [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Drill, wait at the bottom](../../library/holes/drillDwell.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 40. [All manuals](../../library/manuals.md)

## What the machine does

Drills into the face. With Q it goes in one peck at a time and rapids back to R after each one. Without Q it drills in one go. P is a wait at the bottom, L the number of holes.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts |
| Q | Size of every peck; without Q it drills in one go |
| P | Wait at the bottom, in seconds |
| L | Number of holes |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is taken as a place, and on a side hole as a diameter, because every example in the manual uses it that way. Its list of words says it is a distance, as a radius.
- How far above the last depth the rapid move stops is **G83 peck clearance** in KAIJU's machine settings. The manual doesn't give it.
- P is a wait in seconds.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X0 Z5.
G83 Z-25. R2. Q10. P0.5 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G83` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
