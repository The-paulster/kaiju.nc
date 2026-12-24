# Threading in passes - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_centroid`  
**Cycle files:** `thread_passes_cycle_centroid`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed straight in](../../library/threading/infeedStraight.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Centroid lathe G and M codes, PDF p. 20. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in passes. Each one is thinner than the last, so they all remove the same amount, but none is thinner than the smallest cut. The finishing passes come last. It works in one line, with K, D and A, or in two lines, with P and Q.

## Words

First line:

| Word | Meaning |
| --- | --- |
| P | Finishing passes, pull-out (tenths of the lead) and angle, 2 digits each |
| Q | Smallest cut |
| R | Stock for the finishing passes |

Second line:

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| R | Taper, as a radius |
| I | Taper, as a radius, in the one-line form |
| P | Height of the thread |
| K | Height of the thread, in the one-line form |
| Q | First cut |
| D | First cut, in the one-line form |
| A | Angle of the thread, in the one-line form |
| F | Lead |
| E | Lead, instead of F |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The tool moves in and along to each pass in one rapid move, as in the figure.
- Without a first line the machine uses its parameters 49 to 53. KAIJU takes **Thread pull-out** and **Smallest thread cut** from its machine settings, and makes 1 finishing pass without stock.
- E gives the lead instead of F.
- P, Q and D without a decimal point count in the smallest step in KAIJU. On the machine, parameters 245 and 246 decide that.

```gcode
G21 G99
G97 S1000 M3
G0 X22. Z5.
G76 P010060 Q0.1 R0.05
G76 X18. Z-20. P1. Q0.5 F1.5
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G76` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
