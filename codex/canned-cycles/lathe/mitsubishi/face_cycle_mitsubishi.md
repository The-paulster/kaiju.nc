# Facing, one box - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G94`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_cycle_mitsubishi`  
**Cycle files:** `face_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

**Steps and makers:** [Box facing](../../library/turning/boxFacing.md), [Box facing, taper](../../library/turning/boxFacingTaper.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 380, where it is `G79`. [All manuals](../../library/manuals.md)

## What the machine does

Moves at rapid to the depth in Z, faces along X, feeds back out along Z and goes back at rapid. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: Z at the start less Z at the end |
| K | The same as R, in the special format |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The code depends on the control's code list: `G94` in lists 2, 4 and 6, `G79` in lists 3, 5 and 7.
- `K` works on controls set to the special format, parameter 1265 bit 1. The usual word is `R`.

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
| Mitsubishi | `G94` (code lists 2, 4, 6), `G79` (code lists 3, 5, 7) |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)** (`G79`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
