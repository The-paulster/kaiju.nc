# Bolt hole arc - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G36`  
**Machine mode:** Mill  
**Entry ID:** `cycle.bolt_arc_cycle_mitsubishi`  
**Cycle files:** `bolt_arc_cycle_mitsubishi`  
**KAIJU support:** Simulated (G17, G90)

![Holes on an arc: the first angle, the angle between holes, and how many.](patternArc.svg)

**Steps and makers:** [Holes on part of a circle](../../library/patterns/patternArc.md)  
**Source:** Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 432. [All manuals](../../library/manuals.md)

## What the machine does

Makes the holes of the drilling cycle that is on at `K` places on an arc around `X Y`, `P` degrees apart. The drilling cycle is usually started with `L0` or `K0` first, so nothing is drilled before the pattern.

## Words

| Word | Meaning |
| --- | --- |
| X | Center |
| Y | Center |
| I | Radius |
| J | Angle of the first hole |
| P | Angle between holes, + is counterclockwise |
| K | Number of holes |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. Give the angles with a decimal point. KAIJU reads `P15000` as 15000 degrees; the control reads it as 15.

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z5.
G98 G81 Z-10. R2. F200. L0
G36 X50. Y40. I30. J10. P15. K6
G80
G0 Z50.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G36` |
| Mazak | `G36` |
| Syntec | `G136` |

No preset binds this entry yet. Type the code on the machine page's **Cycles** tab. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
