# Threading in passes, special one-line format - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_one_line_cycle_mitsubishi`  
**Cycle files:** `thread_passes_one_line_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed on both sides in turn, shrinking passes](../../library/threading/infeedAlternate.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 416. [All manuals](../../library/manuals.md)

## What the machine does

The one-line `G76` of controls set to the special format: `K` is the height of the thread, `D` the first cut and `A` its angle. The passes get thinner and thinner, down one side. With `P2` the tool cuts on the two sides by turns instead, on machines that have it.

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
| Q | Angle the thread starts at, in degrees |
| P | 2: cuts on both sides in turn |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The start moves toward the thread, not away from it: by the depth of the pass times the tangent of half the angle.
- Finishing passes and their stock are parameters 8058 and 8057 on the control. KAIJU draws none.
- The pull-out is parameter 8014 on the control and KAIJU's own setting here, at 45 degrees.
- `Q` only turns the start of the thread, so it changes nothing in the picture.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X22. Z5.
G76 X18. Z-20. K1. D0.6 F1.5 A60 P2
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G76` (special format, parameter 1265 bit 0 at 1) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
