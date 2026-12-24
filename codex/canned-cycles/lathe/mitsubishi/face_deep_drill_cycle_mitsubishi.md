# Face deep drilling, out after each peck - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83.2`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_deep_drill_cycle_mitsubishi`  
**Cycle files:** `face_deep_drill_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Peck drilling, first peck its own size](../../library/holes/peckFirstDifferent.md), [Peck drilling, retract above R](../../library/holes/peckAboveR.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 462. [All manuals](../../library/manuals.md)

## What the machine does

Drills a deep hole along Z into the face: `I` for the first peck and `K` for the others. After every peck the tool comes out at rapid, past R to where it started, and goes back in to `A` above the last depth.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| I | First peck, as a radius |
| K | Every later peck, as a radius |
| A | How far above the last depth rapid stops, as a radius |
| Q | Wait after every peck, in milliseconds |
| J | Wait outside after every peck, in milliseconds |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- With only `I` or only `K`, every peck is that size. With neither it drills straight down.
- Without `A` the gap is parameter 8013 on the control and KAIJU's peck clearance here.
- `Q` and `J` are waits in whole milliseconds, not a peck size.
- One code drills along X or Z, whichever is in the block. KAIJU needs to be told which: bind this card or the other one.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G95
G97 S1000 M3
G0 X0. Z0.
G83.2 Z110. R20. I30. K20. A5. Q1000 J500 F0.3
X100.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G83.2` (code lists 3, 5, 7), `G79` (code lists 2, 4, 6) |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** (`G79`) and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
