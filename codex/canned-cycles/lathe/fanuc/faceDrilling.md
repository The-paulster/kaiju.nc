# Face drilling - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.faceDrilling`  
**Cycle files:** `face_drill_cycle_fanuc`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 93. [All manuals](../../library/manuals.md)

## What the machine does

Drills along Z into the face. With `Q` it drills in pecks and backs off a little after each one, so the chip breaks. The cycle stays on, so each later line with a position (or only a `C`) is another hole, until `G80` or a motion code.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts: distance from where the tool is, as a radius |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| F | Feed |
| K | Number of holes |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance from where the tool is, not a place, and it is a radius on the side. Without `R`, drilling starts where the tool is.
- `Q` counts in 0.001 mm without a decimal point, and is only for its own line.
- A machine setting (parameter 5101, bit 2) decides whether the drill backs off a little or comes all the way out after a peck. This entry backs off, by **G73 chip-break retract** from the machine page. If yours comes all the way out, give `G83` to [Face drilling, out after each peck](face_peck_cycle_fanuc.md) instead.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G98
G97 S1000 M3
G0 X40. Z5. C0.
G83 Z-20. R-3. Q8000 F100.
C90. Q8000
C180. Q8000
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G83`, or `G83.5` |
| Syntec | `G83` |

FANUC / ISO lathe tables bind this entry to `G83`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
