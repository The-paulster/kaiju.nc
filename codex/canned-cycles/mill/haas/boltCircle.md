# Bolt hole circle - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G70`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.boltCircle`  
**Cycle files:** `bolt_circle_cycle_haas`  
**KAIJU support:** Simulated (G17, G90)

![The circle's center is wherever the tool is when the block runs.](patternCircleHere.svg)

**Steps and makers:** [Holes on a circle around the tool](../../library/patterns/patternCircleHere.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 348. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `L` places around a circle. The tool's own position is the center, so the drilling cycle is started there with `L0`, which drills nothing.

## Words

| Word | Meaning |
| --- | --- |
| I | Radius |
| J | Angle of the first hole |
| L | Number of holes |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. Haas gives only `I`, `J` and `L` for this code. With another word, such as `X`, KAIJU says so and draws nothing.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G70 I20. J0. L6
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G70` |

The **Haas mill (NGC)** preset binds this entry. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
