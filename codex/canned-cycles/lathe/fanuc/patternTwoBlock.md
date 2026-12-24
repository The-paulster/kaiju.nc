# Pattern roughing, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.patternTwoBlock`  
**Cycle files:** `repeat_shape_cycle_fanuc`  
**KAIJU support:** Simulated

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

**Steps and makers:** [Roughing by repeating the shape](../../library/turning/patternRepeating.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 70. [All manuals](../../library/manuals.md)

## What the machine does

Follows the whole shape several times, a little closer each time, until only the finishing stock is left. It suits castings and forgings that already have the shape.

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
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The first pass is `U` and `W` away from the last one, and the steps between passes are equal. With `R1` KAIJU makes only the last pass.
- The lines from `P` to `Q` are only the shape. Their feeds and speeds are for `G70`, and the program goes on after `Q`.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

```gcode
G21 G18 G99
G97 S800 M3
G0 X60. Z5.
G73 U6. W3. R3
G73 P100 Q200 U0.4 W0.1 F0.25
N100 G0 X20. Z2.
G1 Z-20. F0.1
X40. Z-30.
N200 X50.
G70 P100 Q200
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G73` (system A), `G73` (system B), `G75` (system C) |
| Mazak | `G73`, or `G273` with the mill-style codes |
| Syntec | `G73` (code types A and B), `G75` (code type C) |
| EMCO | `G75` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G73`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G75`), **Mach4 lathe**, **Mazak lathe, EIA/ISO (Matrix, series T codes)**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G75`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
