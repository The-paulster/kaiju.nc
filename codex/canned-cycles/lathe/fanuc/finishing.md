# Finishing - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G70`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.finishing`  
**Cycle files:** `finish_cycle_fanuc`  
**KAIJU support:** Simulated

![One pass follows the written shape at its own feeds and speeds, then returns to the start.](finishing.svg)

**Steps and makers:** [Finishing the shape](../../library/turning/finishing.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 74. [All manuals](../../library/manuals.md)

## What the machine does

Follows the shape from line P to line Q once, at the feeds and speeds written in it, and goes back to where it started. It is the finishing cut after `G71`, `G72` or `G73`.

## Words

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| F | Feed, for lines of the shape without one |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- It follows the lines the roughing cycle used: the last ones with these numbers above the `G70`, in the same program.

```gcode
G21 G18 G99
G97 S800 M3
G0 X52. Z2.
G71 U2. R0.5
G71 P100 Q200 U0.4 W0.1 F0.25
N100 G0 X20.
G1 Z-20. F0.1
X40. Z-30.
N200 X52.
G70 P100 Q200
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G70` (system A), `G70` (system B), `G72` (system C) |
| Mitsubishi | `G70` |
| Mazak | `G70`, or `G270` with the mill-style codes |
| Syntec | `G70` (code types A and B), `G72` (code type C) |
| Centroid | `G70` (T series) |
| Mach4 | `G70` |
| EMCO | `G72` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G70`. Presets with this cycle: **Centroid lathe (T-Series)**, **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G72`), **Haas lathe (NGC)**, **Mach4 lathe**, **Mazak lathe, EIA/ISO (Matrix, series T codes)**, **Mitsubishi lathe, G-code list 2 (M800/M80)**, **Mitsubishi lathe, G-code list 3 (M800/M80)**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G72`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
