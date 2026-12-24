# Facing, single pass - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G94`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_cycle_haas`  
**Cycle files:** `face_cycle_haas`  
**KAIJU support:** Simulated

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

**Steps and makers:** [Box facing](../../library/turning/boxFacing.md), [Box facing, taper](../../library/turning/boxFacingTaper.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 357. [All manuals](../../library/manuals.md)

## What the machine does

One facing pass: rapid to Z, feed along X, feed back out, rapid to the start. Each later line with a new X or Z makes another pass. With K it cuts a cone.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| K | Taper: Z at the start less Z at the end |
| F | Feed |
| E | Feed, instead of F |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The taper is K, where FANUC has R.
- E gives the feed instead of F, and stays on for later passes.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X62. Z2.
G94 X20. Z-2. K-1. F0.2
Z-4.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G94` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
