# Holes in the face with a live tool, drilled or tapped - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G60`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_drill_tap_cycle_fagor`  
**Cycle files:** `face_drill_tap_cycle_fagor`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md), [Tapping, right hand](../../library/holes/tapping.md), [Holes on a circle](../../library/patterns/patternCircle.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 204. [All manuals](../../library/manuals.md)

## What the machine does

Drills or taps J holes into the face with a live tool while the part stands still. The first hole is at the angle Q and each next one A farther. B is the first peck, and after each one the tool rapids back to the start, or by H. With B0 it taps.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the holes are |
| Z | Where the holes start |
| I | Depth from Z; positive drills towards Z- |
| Q | Angle of the first hole |
| A | Angle from one hole to the next |
| J | Number of holes |
| B | First peck; B0 taps |
| D | How far above the hole it starts |
| K | Wait at the bottom, in hundredths of a second; tapping has none |
| H | How far it moves back after a peck; without H back to the start |
| C | Where rapid stops above the last depth; 1 mm without C |
| L | Smallest peck, when R makes them smaller |
| R | Drilling: each peck is this many times the last; tapping: kind of tap |
| F | Feed |
| S | Speed of the live tool; its sign is the way it turns |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- S is the speed of the live tool. KAIJU reads it as the spindle's speed, also for the lines after the cycle. With a minus sign, which turns the tool the other way, the cycle has no time.
- Without C the rapid move stops at **G83 peck clearance** in KAIJU's machine settings.
- Turning the part from hole to hole is timed with the C-axis rapid rate in the machine settings.
- R1 and R2 with B0, the two kinds of rigid tapping, make the same moves.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z10.
G60 X40. Z0 I15. B10. Q0 A90. J2 D2. K20 C1. F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G60` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
