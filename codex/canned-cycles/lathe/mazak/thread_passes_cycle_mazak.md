# Threading in passes - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_mazak`  
**Cycle files:** `thread_passes_cycle_mazak`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-27. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in passes that get thinner and thinner, down one side of the thread: every pass starts a little further along Z. The finishing passes go straight in to the full height. Then the tool goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| P | Finishing passes, pull-out (tenths of the lead) and angle, 2 digits each |
| R | Stock for the finishing passes, as a diameter |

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
- `R` in the first line, the finishing stock, is a diameter here: `R0.2` leaves 0.1 on a side.
- There's no smallest cut in the first line, so `Q` there isn't read.
- Without a first line KAIJU can't draw it, because the values are parameters on the control.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X100. Z20.
G76 P011060 R0.2
G76 X60.64 Z-80. P3.68 Q1.8 F6.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G76`, or `G276` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
