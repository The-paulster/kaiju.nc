# Facing, one pass - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G94`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_cycle_centroid`  
**Cycle files:** `face_cycle_centroid`  
**KAIJU support:** Simulated

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

**Steps and makers:** [Box facing](../../library/turning/boxFacing.md), [Box facing, taper](../../library/turning/boxFacingTaper.md)  
**Source:** Centroid lathe G and M codes, PDF p. 26. [All manuals](../../library/manuals.md)

## What the machine does

One facing pass: rapid along Z, feed along X, feed back to the start Z, rapid out. Each later line with a new X or Z makes another pass. With R it cuts a taper.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: Z at the start less Z at the end |
| L | Wait at the end of the cut, in seconds |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- L is a wait at the end of the cut, in seconds.

```gcode
G21 G99
G97 S1000 M3
G0 X52. Z2.
G94 X20. Z-2. R-1. L1.5 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G94` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
