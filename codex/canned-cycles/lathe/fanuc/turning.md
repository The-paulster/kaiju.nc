# OD/ID turning, single pass - FANUC system A

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G90`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.turning`  
**Cycle files:** `turn_cycle_fanuc`  
**KAIJU support:** Simulated

![One rectangle: rapid in, feed along Z, feed out, rapid back.](boxTurning.svg)

**Steps and makers:** [Box turning](../../library/turning/boxTurning.md), [Box turning, taper](../../library/turning/boxTurningTaper.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 35. [All manuals](../../library/manuals.md)

## What the machine does

One box: rapid to X, feed along Z, feed out to the start X, rapid back. It stays on, so each later line with a new X or Z is another box, until a motion code such as `G0`. With `R` the cut is a taper.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is half the difference in diameter: X at the start of the cut less X at its end.
- `G90` is absolute mode in G-code systems B and C, where this cycle is `G77` or `G20`.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X62. Z2.
G90 X56. Z-40. F0.25
X52.
X48.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G90` (system A), `G77` (system B), `G20` (system C) |
| Syntec | `G90` (code type A), `G77` (code type B), `G20` (code type C) |

Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)** (`G77`), **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G20`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** (`G77`) and **Syntec lathe, code type C** (`G20`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
