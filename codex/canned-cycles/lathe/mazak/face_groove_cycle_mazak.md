# Pecking into the face - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_mazak`  
**Cycle files:** `face_groove_cycle_mazak`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-21. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the face along Z: feeds in by `Q`, backs off to break the chip and goes on until Z. Then it comes out, moves over by `P` and starts again, until X. At the end it goes back to where it started. Without X and `P` it drills one hole.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck |

Second line:

| Word | Meaning |
| --- | --- |
| X | Where the last cut is |
| Z | Depth |
| P | Step along X, as a radius, in the smallest step |
| Q | Size of every peck along Z, in the smallest step |
| R | How far it moves away at the bottom; without X its sign is the way |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without its first line, the back off is parameter TC74 on the control and KAIJU's chip-break retract here.
- `R` in the second line moves the tool away at the bottom, against the way it steps. Without X its sign says which way: plus is toward X+.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X30. Z1.
G74 R0.5
G74 X22. Z-6. P2000 Q4000 R0.4 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G74`, or `G274` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
