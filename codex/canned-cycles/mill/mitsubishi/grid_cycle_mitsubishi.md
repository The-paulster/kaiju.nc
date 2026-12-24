# Holes in a grid - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G37.1`  
**Machine mode:** Mill  
**Entry ID:** `cycle.grid_cycle_mitsubishi`  
**Cycle files:** `grid_cycle_mitsubishi`  
**KAIJU support:** Simulated (G17, G90)

![Rows and columns of holes, worked back and forth.](patternGrid.svg)

**Steps and makers:** [Holes in a grid](../../library/patterns/patternGrid.md)  
**Source:** Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 433. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on in `K` rows of `P` holes. The first hole is at `X Y`, and every other row runs back the other way. The drilling cycle is usually started with `L0` or `K0` first, so nothing is drilled before the pattern.

## Words

| Word | Meaning |
| --- | --- |
| X | First hole |
| Y | First hole |
| I | Distance between holes along X |
| P | Number of holes along X |
| J | Distance between rows along Y |
| K | Number of rows |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. A negative `I` or `J` builds the grid in the other direction.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G37.1 X10. Y10. I15. P4 J12. K3
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G37.1` |
| Mazak | `G37.1` |
| Syntec | `G137.1` |

No preset binds this entry yet. Type the code on the machine page's **Cycles** tab. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
