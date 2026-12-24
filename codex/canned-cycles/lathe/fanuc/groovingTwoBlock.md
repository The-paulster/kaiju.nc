# OD/ID peck grooving, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.groovingTwoBlock`  
**Cycle files:** `groove_cycle_fanuc`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md), [Parting off, slower near the center](../../library/turning/partingOff.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 80. [All manuals](../../library/manuals.md)

## What the machine does

Pecks along X into the side, backing off a little after each peck so the chip breaks. With `Z` and `Q` it moves over and pecks again until it reaches `Z`, which cuts a wide groove or several grooves. Without them it cuts one groove, or parts the bar off.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck, as a radius |

Second line:

| Word | Meaning |
| --- | --- |
| X | Depth |
| Z | Where the last cut is |
| P | Size of every peck along X, as a radius, in the smallest step |
| Q | Step along Z, in the smallest step |
| R | How far it moves away at the bottom; without Z its sign is the way |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `P` and `Q` count in 0.001 mm without a decimal point: `P2000` is 2 mm.
- Leave `R` off the second line when the tool can't move sideways at the bottom. Without `Z` its sign says which way the tool moves away: plus is toward Z+.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

```gcode
G21 G18 G99
G97 S600 M3
G0 X42. Z-10.
G75 R0.5
G75 X30. Z-22. P2000 Q3000 F0.08
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G75` (system A), `G75` (system B), `G77` (system C) |
| Syntec | `G75` (code types A and B), `G77` (code type C) |

FANUC / ISO lathe tables bind this entry to `G75`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G77`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G77`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
