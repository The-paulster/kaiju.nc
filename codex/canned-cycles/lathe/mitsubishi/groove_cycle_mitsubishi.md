# Pecking a groove into the side - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_mitsubishi`  
**Cycle files:** `groove_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md), [Parting off, slower near the center](../../library/turning/partingOff.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 414. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the side along X: feeds in by `P`, backs off to break the chip and goes on until X. Then it comes out, moves over by `Q` and starts again, until Z. At the end it goes back to where it started. Without Z and `Q` it cuts one groove.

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
- Without Z there's no way for KAIJU to tell where a plain `R` goes, so it doesn't draw that.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X42. Z-10.
G75 R0.5
G75 X30. Z-16. P4000 Q3000 R-0.4 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G75` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
