# Bolt hole arc - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.boltArc`  
**Cycle files:** `bolt_arc_cycle_haas`  
**KAIJU support:** Simulated (G17, G90)

![Holes on an arc: the first angle, the angle between holes, and how many.](patternArc.svg)

**Steps and makers:** [Holes on part of a circle](../../library/patterns/patternArc.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 349. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `L` places on an arc around the tool's own position, `K` degrees apart.

## Words

| Word | Meaning |
| --- | --- |
| I | Radius |
| J | Angle of the first hole |
| K | Angle between holes, + is counterclockwise |
| L | Number of holes |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. Haas gives only `I`, `J`, `K` and `L` for this code. With another word, such as `X`, KAIJU says so and draws nothing.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G71 I20. J15. K30. L4
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G71` |

The **Haas mill (NGC)** preset binds this entry. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
