# Side drilling, out after each peck - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87.6`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_peck_cycle_fanuc`  
**Cycle files:** `side_peck_cycle_fanuc`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 93. [All manuals](../../library/manuals.md)

## What the machine does

Drills along X into the side in pecks of `Q`, and comes all the way out after each one to clear the chips. The cycle stays on, so each later line with a position (or only a `C`) is another hole, until `G80` or a motion code.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Where the feed starts: distance from where the tool is, as a radius |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| F | Feed |
| K | Number of holes |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance from where the tool is, not a place, and it is a radius on the side. Without `R`, drilling starts where the tool is.
- `Q` counts in 0.001 mm without a decimal point, and is only for its own line.
- A machine can be set to make `G87` drill this way too (parameter 5101, bit 2). If yours is, give this entry `G87` on the machine page's **Cycles** tab, in place of [side drilling](sideDrilling.md).
- The drill goes back in to just above the last depth: **G83 peck clearance** on the machine page.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G98
G97 S1000 M3
G0 X60. Z-10. C0.
G87.6 X30. R-2. Q8000 F100.
C90. Q8000
C180. Q8000
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G87.6`, or `G87` with parameter 5101 bit 2 at 1 |
| EMCO | `G87` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G87.6`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)** and **FANUC lathe, G-code system C (0i-TF / 30i-TB)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
