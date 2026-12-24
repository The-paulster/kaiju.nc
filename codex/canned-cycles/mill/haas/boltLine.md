# Bolt holes along an angle - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.boltLine`  
**Cycle files:** `bolt_line_cycle_haas`  
**KAIJU support:** Simulated (G17, G90)

![Evenly spaced holes on a straight line at an angle.](patternLine.svg)

**Steps and makers:** [Holes on a line](../../library/patterns/patternLine.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 349. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `L` places along a line. The first hole is where the tool is, as in the drawing in Haas's manual.

## Words

| Word | Meaning |
| --- | --- |
| I | Distance between holes |
| J | Angle of the line |
| L | Number of holes |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. Haas gives only `I`, `J` and `L` for this code. With another word, such as `X`, KAIJU says so and draws nothing.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X5. Y5. Z5.
G98 G81 Z-10. R2. F200. L0
G72 I10. J45. L4
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G72` |

The **Haas mill (NGC)** preset binds this entry. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
