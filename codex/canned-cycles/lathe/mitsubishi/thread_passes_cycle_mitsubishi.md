# Threading in passes, two lines - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_mitsubishi`  
**Cycle files:** `thread_passes_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 416. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in passes that get thinner and thinner, down one side of the thread: every pass starts a little further along Z. The finishing passes go straight in and share the finishing stock. Then the tool goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| P | Finishing passes, pull-out (tenths of the lead) and angle, 2 digits each |
| Q | Smallest cut, in the smallest step |
| R | Stock for the finishing passes |

Second line:

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| R | Taper: X at the start less X at the end, as a radius |
| P | Height of the thread, in the smallest step |
| Q | First cut, in the smallest step |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The start moves toward the thread, not away from it: by the depth of the pass times the tangent of half the angle.
- The first line's values stay until the program gives others. Without one KAIJU can't know them, because they are parameters on the control.
- The control stops with an alarm, and so does KAIJU, when the thread is higher than the way in from where the tool is.
- The special one-line format has its own card.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z70.
G76 P011560 R0.2
G76 U-28. W-46. R-9. P6. Q3.5 F4.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G76` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
