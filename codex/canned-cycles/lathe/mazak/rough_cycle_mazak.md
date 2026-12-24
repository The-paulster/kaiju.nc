# Roughing along Z, to a shape - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.rough_cycle_mazak`  
**Cycle files:** `rough_cycle_mazak`  
**KAIJU support:** Simulated

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along Z, with hollows](../../library/turning/roughingPockets.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-9. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z, each one `U` deep, down to the shape between line P and line Q. After a layer the tool pulls away by `R` at 45 degrees and goes back. At the end it follows the shape once and goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | Depth of cut, as a radius |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| D | Depth of cut, as a radius, instead of the first line |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `D` in the second line, as in the manual's samples, is the depth of cut and is used instead of the first line. KAIJU's chip-break retract is then the pull-away when `R` was never given.
- A shape with a hollow needs both X and Z in its first line, such as `N100 G0 X50. W0`.
- When the shape's first line has `G1`, the tool moves in to every layer at the feed.
- Parameter TC4 on the control can pull the tool straight up the wall instead. KAIJU always draws 45 degrees.
- `A`, a shape in another program, isn't read.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X100. Z0.
G71 P101 Q103 U0.5 W0.5 D4000 F0.5
N101 G1 X90. F0.5
N102 Z-20.
N103 X100.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G71`, or `G271` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
