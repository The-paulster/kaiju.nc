# Side boring - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G89`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_bore_cycle_mitsubishi`  
**Cycle files:** `side_bore_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Bore or ream, feed out at its own feed](../../library/holes/boringFastOut.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 460. [All manuals](../../library/manuals.md)

## What the machine does

Bores along X into the side: feeds in to the depth, waits with `P`, and feeds back out to R at twice the feed.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| F | Feed |
| K | Number of holes |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G89 X30. R-2. P500 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G89` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
