# Holes in the side with a live tool, drilled or tapped - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G61`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_drill_tap_cycle_fagor`  
**Cycle files:** `side_drill_tap_cycle_fagor`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md), [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 208. [All manuals](../../library/manuals.md)

## What the machine does

Drills or taps J holes into the side with a live tool while the part stands still. The first hole is at the angle Q and each next one A farther. The words are those of G60, with the depth I toward the center.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the holes start |
| Z | Where the holes are |
| I | Depth from X, as a radius; positive drills towards X- |
| Q | Angle of the first hole |
| A | Angle from one hole to the next |
| J | Number of holes |
| B | First peck, as a radius; B0 taps |
| D | How far above the hole it starts, as a radius |
| K | Wait at the bottom, in hundredths of a second; tapping has none |
| H | How far it moves back after a peck, as a radius; without H to the start |
| C | Where rapid stops above the last depth, as a radius; 1 mm without C |
| L | Smallest peck, as a radius, when R makes them smaller |
| R | Drilling: each peck is this many times the last; tapping: kind of tap |
| F | Feed |
| S | Speed of the live tool; its sign is the way it turns |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- S is the speed of the live tool. KAIJU reads it as the spindle's speed, also for the lines after the cycle. With a minus sign, which turns the tool the other way, the cycle has no time.
- I, B, D, H, C and L are radii.
- Without C the rapid move stops at **G83 peck clearance** in KAIJU's machine settings.
- Turning the part from hole to hole is timed with the C-axis rapid rate in the machine settings.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z10.
G61 X40. Z-10. I10. B6. Q0 A90. J2 D2. K20 C1. F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G61` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
