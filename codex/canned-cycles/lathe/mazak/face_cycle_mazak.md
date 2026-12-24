# Facing, one box - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G94`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_cycle_mazak`  
**Cycle files:** `face_cycle_mazak`  
**KAIJU support:** Simulated

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

**Steps and makers:** [Box facing](../../library/turning/boxFacing.md), [Box facing, taper](../../library/turning/boxFacingTaper.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-6. [All manuals](../../library/manuals.md)

## What the machine does

Moves at rapid to the depth in Z, faces along X, feeds back out along Z and goes back at rapid. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: Z at the start less Z at the end |
| K | The same as R |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The manual names the taper `R` in the text and `K` in the formats, so KAIJU takes either.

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
| Mazak | `G94`, or `G294` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
