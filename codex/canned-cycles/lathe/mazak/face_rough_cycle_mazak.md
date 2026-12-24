# Roughing along X, to a shape - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_rough_cycle_mazak`  
**Cycle files:** `face_rough_cycle_mazak`  
**KAIJU support:** Simulated

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

**Steps and makers:** [Roughing along X](../../library/turning/roughingAlongX.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-14. [All manuals](../../library/manuals.md)

## What the machine does

The same as `G71`, but the layers are cut along X: each one is `W` deep in Z. At the end the tool follows the shape once and goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| W | Depth of cut |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| D | Depth of cut, instead of the first line |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `D` in the second line, as in the manual's samples, is the depth of cut and is used instead of the first line. KAIJU's chip-break retract is then the pull-away when `R` was never given.
- The shape is written from the chuck side outward, so its first line moves Z.
- Parameter TC4 on the control can pull the tool straight off the wall instead. KAIJU always draws 45 degrees.
- `A`, a shape in another program, isn't read.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X40. Z2.
G72 W3. R1.
G72 P10 Q20 U1. W0.2 D3. F0.3
N10 G0 Z-4.
G1 X20.
N20 Z2.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G72`, or `G272` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
