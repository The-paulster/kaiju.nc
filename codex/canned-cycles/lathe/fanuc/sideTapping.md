# Side tapping - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.sideTapping`  
**Cycle files:** `side_tap_cycle_fanuc`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 97. [All manuals](../../library/manuals.md)

## What the machine does

Taps along X into the side: feeds in, turns the spindle the other way and feeds back out. The cycle stays on, so each later line with a position (or only a `C`) is another hole, until `G80` or a motion code.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Where the feed starts: distance from where the tool is, as a radius |
| P | Wait at the bottom, in milliseconds |
| F | Feed |
| K | Number of holes |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance from where the tool is, not a place, and it is a radius on the side. Without `R`, drilling starts where the tool is.
- The feed is the one you program. KAIJU doesn't check it against the tap's lead.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G98
G97 S1000 M3
G0 X60. Z-10. C0.
G88 X30. R-2. F1000.
C90.
C180.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G88` |
| Syntec | `G88` |
| EMCO | `G88` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G88`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)**, **FANUC lathe, G-code system C (0i-TF / 30i-TB)**, **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
