# Spot drilling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G82`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.haas.spotDrilling`  
**Cycle files:** `face_spot_cycle_haas`  
**KAIJU support:** Simulated

![The drill feeds to Z, waits there for P, then rapids out.](drillDwell.svg)

**Steps and makers:** [Drill, wait at the bottom](../../library/holes/drillDwell.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 345. [All manuals](../../library/manuals.md)

## What the machine does

Rapids to R, feeds to Z, waits there for P, then rapids out to the start. It drills again at every new position until G80.

## Words

| Word | Meaning |
| --- | --- |
| Z | Bottom of the hole |
| R | Where the feed starts |
| P | Wait at the bottom, in seconds when written with a decimal point |
| F | Feed |
| L | Number of holes, with U or W the distance between them |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- P80 is 80 milliseconds and P0.08 is the same in seconds.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z10.
G82 Z-6. R2. P80 F0.1
X30.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G82` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
