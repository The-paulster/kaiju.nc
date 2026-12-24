# Drilling or tapping on the center line - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.center_drill_tap_cycle_fagor`  
**Cycle files:** `center_drill_tap_cycle_fagor`  
**KAIJU support:** Simulated

![Three stages of a G83 hole: each peck feeds down by Q, rapids back to R, then rapids down to just above the last depth.](peckDrilling.svg)

**Steps and makers:** [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md), [Tapping, right hand](../../library/holes/tapping.md), [Peck drilling, first peck its own size](../../library/holes/peckFirstDifferent.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 176. [All manuals](../../library/manuals.md)

## What the machine does

Drills or taps a hole along Z on the center line, I deep. B is the first peck, and after each one the tool rapids back to the start, or by H. With R every peck is R times the one before, but never smaller than L. With B0 it taps instead: in at the feed, and out at the feed with the spindle turning the other way.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the hole is |
| Z | Where the hole starts |
| I | Depth from Z; positive drills towards Z- |
| B | First peck; B0 taps |
| D | How far above the hole it starts |
| K | Wait at the bottom, in hundredths of a second |
| H | How far it moves back after a peck; without H back to the start |
| C | Where rapid stops above the last depth; 1 mm without C |
| L | Smallest peck, when R makes them smaller |
| R | Drilling: each peck is this many times the last; tapping: kind of tap |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without C the machine stops the rapid move 1 mm above the last depth. KAIJU uses **G83 peck clearance** in its machine settings, which is also 1 mm unless you change it.
- K counts in hundredths of a second: K50 is half a second.
- The tool stays D in front of the hole at the end.
- Rigid tapping, R1 or R2 with B0, makes the same moves.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z20.
G83 X0 Z0 I25. B10. D2. K50 C1. F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G83` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
