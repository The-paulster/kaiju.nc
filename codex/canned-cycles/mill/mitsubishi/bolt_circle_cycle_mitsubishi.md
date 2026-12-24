# Bolt hole circle - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G34`  
**Machine mode:** Mill  
**Entry ID:** `cycle.bolt_circle_cycle_mitsubishi`  
**Cycle files:** `bolt_circle_cycle_mitsubishi`  
**KAIJU support:** Simulated (G17, G90)

![Holes spaced evenly on a circle around a center you give.](patternCircle.svg)

**Steps and makers:** [Holes on a circle](../../library/patterns/patternCircle.md)  
**Source:** Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 430. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `K` places around a circle with its center at `X Y`. The drilling cycle is usually started with `L0` or `K0` first, so nothing is drilled before the pattern.

## Words

| Word | Meaning |
| --- | --- |
| X | Center |
| Y | Center |
| I | Radius |
| J | Angle of the first hole |
| K | Number of holes, - goes clockwise |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. Without `X` or `Y`, the tool's own position is used for that axis.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G34 X50. Y40. I20. J30. K6
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G34` |
| Mazak | `G34.1` |
| Syntec | `G134` |

No preset binds this entry yet. Type the code on the machine page's **Cycles** tab. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
