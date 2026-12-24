# Threads at once from several turrets, one-line format - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76.1`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_two_tools_cycle_mitsubishi`  
**Cycle files:** `thread_two_tools_cycle_mitsubishi`  
**KAIJU support:** Simulated

![Two turrets cut the same groove. One takes the odd passes, the other the even ones.](threadTwoTools.svg)

**Steps and makers:** [Two tools on one thread, by turns](../../library/threading/threadTwoTools.md), [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 802. [All manuals](../../library/manuals.md)

## What the machine does

Several turrets each cut a thread of their own on one spindle, all at once. KAIJU draws the thread this program cuts, in the one-line format: `K` is the height, `D` the first cut and `A` the angle.

## Words

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| I | Taper: X at the start less X at the end, as a radius |
| K | Height of the thread |
| D | First cut |
| F | Lead |
| A | Angle of the thread |
| J | Part systems that cut together, one digit each |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `J` says which part systems cut together, one digit each. KAIJU doesn't wait for the others, so the time is only this program's.
- The two-line format isn't drawn: its first line is a `G76` line, which KAIJU can't share with `G76.1`.
- Finishing passes and their stock are parameters 8058 and 8057 on the control. KAIJU draws none.
- The pull-out is parameter 8014 on the control and KAIJU's own setting here, at 45 degrees.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X22. Z5.
G76.1 X18. Z-20. K1. D0.6 J12 F1.5 A60
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G76.1` (special format, parameter 1265 bit 0 at 1) |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
