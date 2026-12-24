# Threading in passes - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_passes_cycle_haas`  
**Cycle files:** `thread_passes_cycle_haas`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed on both sides in turn, shrinking passes](../../library/threading/infeedAlternate.md), [Infeed along one side, equal passes](../../library/threading/infeedOneSideEven.md), [Infeed on both sides in turn, equal passes](../../library/threading/infeedAlternateEven.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 341. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread K high in passes, the first one D deep. P1 and P2 cut less each time, so each pass removes the same amount; P3 and P4 go D deeper every time. P1 and P3 cut with one edge, P2 and P4 with both in turn. Near the end the tool pulls out at an angle.

## Words

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| K | Height of the thread, as a radius |
| D | Depth of the first cut |
| I | Taper: X at the start less X at the end, as a radius |
| A | Angle of the tool, 0 to 120 degrees |
| P | 1 or 3 cuts on one side, 2 or 4 on both; 1 and 2 cut less each time |
| Q | Angle the thread starts at, in thousandths of a degree |
| F | Lead |
| E | Lead, instead of F |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without P it cuts as P1.
- The smallest cut (Setting 99) is **Smallest thread cut** on the machine page. The stock for the last pass (Setting 86, or 289) counts as 0.
- The path for P2 and P4 isn't drawn in the manual. KAIJU swaps sides every pass.
- The last pass begins at the start Z and earlier ones a little before it, as in the figure.
- The pull-out (Setting 95) is **Thread pull-out** on the machine page, at 45 degrees. M24 turns it off and M23 turns it back on.
- Q changes where the thread starts around the part, not the path KAIJU draws.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X24. Z5.
G76 X18. Z-20. K1. D0.5 A60 F1.5
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G76` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
