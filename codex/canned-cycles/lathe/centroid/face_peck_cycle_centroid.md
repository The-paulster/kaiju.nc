# Face drilling, out after each peck - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_peck_cycle_centroid`  
**Cycle files:** `face_peck_cycle_centroid`  
**KAIJU support:** Simulated

![Three stages of a G83 hole: each peck feeds down by Q, rapids back to R, then rapids down to just above the last depth.](peckDrilling.svg)

**Steps and makers:** [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Centroid lathe G and M codes, PDF p. 21. [All manuals](../../library/manuals.md)

## What the machine does

Drills on the center line one peck at a time. After each peck it rapids back to R to clear the chips, rapids down to just above the last depth and feeds on.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts |
| Q | Size of every peck |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- How far above the last depth the rapid move stops is parameter 83 on the machine, and **G83 peck clearance** in KAIJU's machine settings.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G99
G97 S1000 M3
G0 X0 Z5.
G83 Z-25. R2. Q10. F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G83` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
