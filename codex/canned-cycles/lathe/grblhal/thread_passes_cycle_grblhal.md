# Threading in passes - grblHAL

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_grblhal`  
**Cycle files:** `thread_passes_cycle_grblhal`  
**KAIJU support:** Simulated

![One number sets anything between equal passes and equal chip area.](infeedAdjustable.svg)

**Steps and makers:** [Infeed with adjustable shrinking](../../library/threading/infeedAdjustable.md), [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md)  
**Source:** [grblHAL wiki](https://github.com/grblHAL/core/wiki/Additional-G--and-M-codes); the threading itself is described in the [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html), `G76`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread in one line, from where the tool is to Z. The words are those of LinuxCNC's G76: I to the top of the thread, J the first cut, K the full height, R how fast the cuts get smaller, H extra passes.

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

- There is no manual page for it, so the moves are from grblHAL's own source code.
- The last pass starts where the tool was, and earlier ones farther back.
- grblHAL keeps L, E, H, R and Q for the next G76. In KAIJU every G76 needs its own.
- X, for a taper along the whole thread, is refused.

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
| grblHAL | `G76` |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
