# Threading in passes, one or more starts - Syntec

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_syntec`  
**Cycle files:** `thread_passes_cycle_syntec`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Thread with several starts](../../library/threading/threadMultiStart.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Syntec lathe programming guide, PDF p. 101, where it is `G78`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in passes that get thinner and thinner, down one side of the thread. The finishing passes go straight in to the full height. With `H` every pass is made once for each thread side by side, each from its own angle of the spindle.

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
| F | Pitch, from one thread to the next |
| H | Number of threads side by side |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The start moves toward the thread, not away from it: by the depth of the pass times the tangent of half the angle.
- With `H`, `F` is the pitch from one thread to the next, and the lead is `F` times `H`.
- The guide doesn't say whether the threads are cut in turn at every depth, or one after the other. KAIJU cuts them in turn.
- The pull-out is counted in pitches.
- `E`, threads per inch, isn't read: write `F`.
- The code depends on the control's code type: `G76` in A and B, `G78` in C.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z70.
G76 P011060 Q150 R20
G76 X36.75 Z20. R0. P1624 Q1000 H3 F2.5
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Syntec | `G76` (code types A and B), `G78` (code type C) |

Presets with this cycle: **Syntec lathe, code type A**, **Syntec lathe, code type B** and **Syntec lathe, code type C** (`G78`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
