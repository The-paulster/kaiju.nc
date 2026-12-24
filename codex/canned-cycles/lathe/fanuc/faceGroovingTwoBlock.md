# Face peck drilling / grooving, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.faceGroovingTwoBlock`  
**Cycle files:** `face_groove_cycle_fanuc`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 78. [All manuals](../../library/manuals.md)

## What the machine does

Pecks along Z into the face, backing off a little after each peck so the chip breaks. With `X` and `P` it moves over and pecks again until it reaches `X`, which cuts a wide groove in the face. Without them it drills one hole.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck |

Second line:

| Word | Meaning |
| --- | --- |
| X | Where the last cut is |
| Z | Depth |
| P | Step along X, as a radius, in the smallest step |
| Q | Size of every peck along Z, in the smallest step |
| R | How far it moves away at the bottom; without X its sign is the way |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `P` and `Q` count in 0.001 mm without a decimal point: `Q5000` is 5 mm.
- Leave `R` off the second line when the tool can't move sideways at the bottom, as with a drill. Without `X` its sign says which way the tool moves away: plus is toward X+.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X0. Z3.
G74 R0.5
G74 Z-30. Q8000 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G74` (system A), `G74` (system B), `G76` (system C) |
| Syntec | `G74` (code types A and B), `G76` (code type C) |

FANUC / ISO lathe tables bind this entry to `G74`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G76`), **Mach4 lathe**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G76`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
