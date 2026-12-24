# Threading in passes - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_mach4`  
**Cycle files:** `thread_passes_cycle_mach4`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed on both sides in turn, shrinking passes](../../library/threading/infeedAlternate.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed on both sides in turn, equal passes](../../library/threading/infeedAlternateEven.md), [Infeed along one side, equal passes](../../library/threading/infeedOneSideEven.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 37. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in passes, in two lines as on FANUC. K in the first line picks how it moves in: K0 and K2 cut with one edge, K1 and K3 with both in turn. With K0 and K1 each pass is thinner than the last; with K2 and K3 they are all Q deep.

## Words

First line:

| Word | Meaning |
| --- | --- |
| P | Finishing passes, pull-out (tenths of the lead) and angle, 2 digits each |
| Q | Smallest cut |
| R | Stock for the finishing passes |
| K | 0 one side, 1 both in turn; 2 and 3 the same with equal cuts |

Second line:

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| R | Taper, as a radius |
| P | Height of the thread |
| Q | First cut |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- P, Q and R are in mm, also without a decimal point.
- With K1 and K3 every second pass comes in along the other side of the thread. The manual names this but doesn't show where each pass starts, so that is KAIJU's choice.
- The smallest cut Q in the first line isn't used with K2 and K3.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X22. Z5.
G76 P010060 Q0.1 R0.05 K1
G76 X18. Z-20. P1. Q0.5 F1.5
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G76` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
