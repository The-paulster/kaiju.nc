# Facing roughing, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.facingTwoBlock`  
**Cycle files:** `face_rough_cycle_fanuc`  
**KAIJU support:** Simulated

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

**Steps and makers:** [Roughing along X](../../library/turning/roughingAlongX.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 66. [All manuals](../../library/manuals.md)

## What the machine does

The same as `G71`, but the layers are cut along X: each one is `W` deep in Z. At the end the tool follows the shape once, leaves the finishing stock and goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| W | Depth of cut |
| R | How far the tool pulls away after a layer |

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

- The shape is written from the chuck side outward, so its first line moves Z.
- The lines from `P` to `Q` are only the shape. Their feeds and speeds are for `G70`, and the program goes on after `Q`.
- The last layer takes what is left, so it can be thinner than `W`.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

```gcode
G21 G18 G99
G97 S800 M3
G0 X62. Z2.
G72 W2. R0.5
G72 P100 Q200 U0.4 W0.1 F0.25
N100 G0 Z-20.
G1 X40. F0.1
X30. Z-10.
N200 Z2.
G70 P100 Q200
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G72` (system A), `G72` (system B), `G74` (system C) |
| Syntec | `G72` (code types A and B), `G74` (code type C) |
| EMCO | `G74` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G72`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G74`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G74`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
