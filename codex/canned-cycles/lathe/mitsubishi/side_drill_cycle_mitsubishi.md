# Side drilling - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_drill_cycle_mitsubishi`  
**Cycle files:** `side_drill_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck drilling, chip break](../../library/holes/highSpeedPeck.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 440. [All manuals](../../library/manuals.md)

## What the machine does

Drills along X into the side, at rapid to R and then at the feed. With `Q` it pecks: it backs off a little after every peck to break the chip. It comes out at rapid.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| F | Feed |
| K | Number of holes |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- `Q` is needed in every block that pecks. Without it the tool drills straight down.
- How far it backs off is parameter 8013 on the control and KAIJU's chip-break retract here.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G87 X30. R-2. Q5000 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G87` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
