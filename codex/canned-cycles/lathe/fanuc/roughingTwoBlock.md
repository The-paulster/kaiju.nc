# OD/ID roughing, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.roughingTwoBlock`  
**Cycle files:** `rough_cycle_fanuc`  
**KAIJU support:** Simulated

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along Z, with hollows](../../library/turning/roughingPockets.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 52. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z, each one `U` deep, down to the shape between line P and line Q. After a layer the tool pulls away by `R` at 45 degrees and goes back. At the end it follows the shape once, leaves the finishing stock and goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | Depth of cut, as a radius |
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

- The lines from `P` to `Q` are only the shape. Their feeds and speeds are for `G70`, and the program goes on after `Q`.
- A shape with a hollow needs both X and Z in its first line, such as `N100 G0 X50. W0`. KAIJU then clears each hollow to its bottom before the next one, and follows the shape after every layer instead of pulling away at 45 degrees.
- The last layer takes what is left, so it can be thinner than `U`.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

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
| FANUC | `G71` (system A), `G71` (system B), `G73` (system C) |
| Syntec | `G71` (code types A and B), `G73` (code type C) |
| EMCO | `G73` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G71`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G73`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G73`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
