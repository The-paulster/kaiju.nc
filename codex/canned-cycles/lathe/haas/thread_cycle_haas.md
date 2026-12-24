# Threading, single pass - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_cycle_haas`  
**Cycle files:** `thread_cycle_haas`  
**KAIJU support:** Simulated

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

**Steps and makers:** [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md), [Thread with several starts](../../library/threading/threadMultiStart.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 355. [All manuals](../../library/manuals.md)

## What the machine does

One thread pass: rapid to X, cut the thread to Z, rapid out, rapid to the start. Near the end the tool pulls out at an angle. Each later line with a new X makes another pass. With I it cuts a taper thread.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| I | Taper: X at the start less X at the end, as a radius |
| Q | Angle the thread starts at, in thousandths of a degree |
| F | Lead |
| E | Lead, instead of F |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The taper is I, where FANUC has R.
- The pull-out (Setting 95) is **Thread pull-out** on the machine page, at 45 degrees. M24 turns it off and M23 turns it back on.
- Q is needed in every line that uses it. It changes where the thread starts around the part, not the path KAIJU draws.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X26. Z5.
G92 X19. Z-20. I-1. F1.5
X18.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G92` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
