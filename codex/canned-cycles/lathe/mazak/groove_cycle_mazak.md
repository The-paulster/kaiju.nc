# Pecking a groove into the side - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_mazak`  
**Cycle files:** `groove_cycle_mazak`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md), [Parting off, slower near the center](../../library/turning/partingOff.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-24. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the side along X: feeds in by `P`, backs off to break the chip and goes on until X. Then it comes out, moves over by `Q` and starts again, until Z. At the end it goes back to where it started. Without Z and `Q` it cuts one groove.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck, as a radius |

Second line:

| Word | Meaning |
| --- | --- |
| X | Depth |
| Z | Where the last cut is |
| P | Size of every peck along X, as a radius, in the smallest step |
| Q | Step along Z, in the smallest step |
| R | How far it moves away at the bottom; without Z its sign is the way |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without its first line, the back off is parameter TC74 on the control and KAIJU's chip-break retract here.
- `R` in the second line moves the tool away at the bottom, against the way it steps. Without Z its sign says which way: plus is toward Z+.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X42. Z-10.
G75 R0.5
G75 X30. Z-16. P4000 Q3000 R0.4 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G75`, or `G275` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
