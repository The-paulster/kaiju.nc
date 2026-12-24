# Pattern roughing - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.repeat_shape_cycle_haas`  
**Cycle files:** `repeat_shape_cycle_haas`  
**KAIJU support:** Simulated

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

**Steps and makers:** [Roughing by repeating the shape](../../library/turning/patternRepeating.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 333. [All manuals](../../library/manuals.md)

## What the machine does

Follows the whole shape D times. The first pass is I and K farther out than the last, and the last one leaves U and W for finishing. Good for castings that already have the shape.

## Words

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Number of passes |
| I | How much farther out in X the first pass is than the last, as a radius |
| K | How much farther out in Z the first pass is than the last |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The passes are evenly spaced.
- D is a whole number. The machine alarms when it has a decimal point; KAIJU only alarms when it isn't whole.
- Before each pass KAIJU rapids to the start point moved by that pass's distance, as the figure shows.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z5.
G73 P10 Q20 I6. K3. D2 U1. W0.2 F0.3
N10 G0 X30. Z2.
G1 Z-20.
N20 X50.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G73` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
