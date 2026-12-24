# Threading in passes - LinuxCNC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_linuxcnc`  
**Cycle files:** `thread_passes_cycle_linuxcnc`  
**KAIJU support:** Simulated

![One number sets anything between equal passes and equal chip area.](infeedAdjustable.svg)

**Steps and makers:** [Infeed with adjustable shrinking](../../library/threading/infeedAdjustable.md), [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed straight in](../../library/threading/infeedStraight.md)  
**Source:** [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html), `G76`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in one line, from where the tool is to Z. I says how far the top of the thread is from the tool, J is the first cut and K the full height. R sets how fast the cuts get smaller, H adds passes at full height, and with E and L the thread slopes in or out at its ends.

## Words

| Word | Meaning |
| --- | --- |
| Z | End of the thread |
| P | Pitch |
| I | From the tool to the thread's top; negative for an outside thread |
| J | First cut |
| K | Height of the thread |
| R | 1 for equal cuts, 2 for equal chips, more for smaller ones |
| Q | Angle it moves in at |
| H | Extra passes at full height |
| E | Length of the slope in or out |
| L | Which ends slope: 0 none, 1 in, 2 out, 3 both |

`W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- I, J and K are diameters with G7 and radii with G8. KAIJU follows the machine's setting for X.
- The tool ends at Z, at the X where it started.
- Q moves both ends of a pass, so the end of a pass shifts along with its start.
- The page doesn't give every height and shift. Those are from LinuxCNC's own source code.
- D, the angle where the thread starts, is refused.

```gcode
G21 G18 G95
G97 S1000 M3
G0 X22. Z5.
G76 P1.5 Z-20. I-2. J1. K2. R2. Q30. H0
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| LinuxCNC | `G76` |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
