# Bolt holes along an angle - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G35`  
**Machine mode:** Mill  
**Entry ID:** `cycle.bolt_line_cycle_mitsubishi`  
**Cycle files:** `bolt_line_cycle_mitsubishi`  
**KAIJU support:** Simulated (G17, G90)

![Evenly spaced holes on a straight line at an angle.](patternLine.svg)

**Steps and makers:** [Holes on a line](../../library/patterns/patternLine.md)  
**Source:** Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 431. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `K` places along a line. The first hole is at `X Y`. The drilling cycle is usually started with `L0` or `K0` first, so nothing is drilled before the pattern.

## Words

| Word | Meaning |
| --- | --- |
| X | First hole |
| Y | First hole |
| I | Distance between holes |
| J | Angle of the line |
| K | Number of holes |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. A negative `I` goes the other way along the line.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G35 X20. Y10. I15. J30. K5
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G35` |
| Mazak | `G35` |
| Syntec | `G135` |

No preset binds this entry yet. Type the code on the machine page's **Cycles** tab. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
