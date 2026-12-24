# Facing, single pass - FANUC system A

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G94`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.facing`  
**Cycle files:** `face_cycle_fanuc`  
**KAIJU support:** Simulated

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

**Steps and makers:** [Box facing](../../library/turning/boxFacing.md), [Box facing, taper](../../library/turning/boxFacingTaper.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 43. [All manuals](../../library/manuals.md)

## What the machine does

One box the other way round: rapid to Z, feed along X, feed back to the start Z, rapid out. It stays on, so each later line with a new Z is another box, until a motion code such as `G0`. With `R` the face is a taper.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: Z at the start less Z at the end |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is Z at the start of the cut less Z at its end.
- `G94` is feed per minute in G-code systems B and C, where this cycle is `G79` or `G24`.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X62. Z2.
G94 X20. Z-1. F0.2
Z-2.
Z-3.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G94` (system A), `G79` (system B), `G24` (system C) |
| Syntec | `G94` (code type A), `G79` (code type B), `G24` (code type C) |

Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)** (`G79`), **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G24`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** (`G79`) and **Syntec lathe, code type C** (`G24`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
