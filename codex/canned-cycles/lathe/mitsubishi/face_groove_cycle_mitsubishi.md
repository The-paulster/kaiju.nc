# Pecking into the face - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_mitsubishi`  
**Cycle files:** `face_groove_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 412. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the face along Z: feeds in by `Q`, backs off to break the chip and goes on until Z. Then it comes out, moves over by `P` and starts again, until X. At the end it goes back to where it started. Without X and `P` it drills one hole.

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
| R | How far it moves away at the bottom; with a minus not after the first cut |
| I | The same as P, in the special format |
| K | The same as Q, in the special format |
| D | The same as R, in the special format |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- With a plain `R` the tool also moves away after the first cut, where it may still be in the groove. With a minus it does so only from the second cut on. The sign never changes the way.
- The control stops with an alarm, and so does KAIJU, when a peck is deeper than the groove, a step is longer than the way along, or a back off or move away is longer than a peck or a step.
- Without its first line, the back off is parameter 8056 on the control and KAIJU's chip-break retract here.
- In the special one-line format, `I` is `P`, `K` is `Q` and `D` is `R`.
- Without X there's no way for KAIJU to tell where a plain `R` goes, so it doesn't draw that.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X30. Z1.
G74 R0.5
G74 X22. Z-6. P2000 Q4000 R-0.4 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G74` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
