# Broaching - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G156`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.broach_cycle_haas`  
**Cycle files:** `broach_cycle_haas`  
**KAIJU support:** Simulated

![The spindle stands still. The tool is pushed down like a chisel, one thin slice after another, to cut a keyway or a slot with square corners.](broaching.svg)

**Steps and makers:** [Broaching](../../library/milling/broaching.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 366. [All manuals](../../library/manuals.md)

## What the machine does

Broaches a keyway or a spline along Z with the spindle held still. Each stroke feeds to Z, moves off the wall by D and rapids back. Then the tool steps out by I and cuts again, until it reaches X. With K a stroke is cut in steps, with a small back-off after each. The cycle stays on, so a later line with only a C cuts the next slot, until G80.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the last slice is, as a diameter |
| Z | Depth |
| I | Thickness of a slice, as a radius |
| K | Size of every step along Z |
| D | How far it moves off the wall at the bottom, plus or minus X, as a radius |
| C | Where the part is turned to |
| F | Feed per minute |

`U` gives X and `W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Turn the spindle to its place with M19 before the cycle, on a line of its own.
- A keyway cut along Y (Y or V) isn't simulated.
- KAIJU backs off after each K step by the chip-break retract from the machine page. On the machine it's Setting 22.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G98 G0 X20. Z5.
G156 X21. Z-10. I0.25 D-0.2 F1000.
C90.
G80
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G156` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
