# Roughing by repeating the shape - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.repeat_shape_cycle_mitsubishi`  
**Cycle files:** `repeat_shape_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

**Steps and makers:** [Roughing by repeating the shape](../../library/turning/patternRepeating.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 406. [All manuals](../../library/manuals.md)

## What the machine does

Follows the whole shape several times, closer each time, until only the finishing stock is left. It suits castings and forgings. After every pass the tool goes at rapid to where the next one starts.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | How far away the first pass is in X, as a radius |
| W | How far away the first pass is in Z |
| R | Number of passes |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| I | First pass away in X, as a radius, in the special format |
| K | First pass away in Z, in the special format |
| D | Number of passes, in the special format |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The stock goes on the side the tool starts from, whatever the sign of `U`, `W`, `I` and `K`. A control with parameter 1273 bit 2 at 1 follows the signs instead.
- In the special one-line format, `I` and `K` are how far away the first pass is and `D` is the number of passes.
- `A`, a shape in another program, isn't read.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z5.
G73 P10 Q20 U1. W0.2 I6. K3. D2 F0.3
N10 G0 X30. Z2.
G1 Z-20.
N20 X50.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G73` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
