# Threading, one pass - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_cycle_mazak`  
**Cycle files:** `thread_cycle_mazak`  
**KAIJU support:** Simulated

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

**Steps and makers:** [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-4. [All manuals](../../library/manuals.md)

## What the machine does

Cuts one thread pass: rapid in, thread along Z, pull out near the end, then rapid out and back. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| I | The same as R |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The manual names the taper `R` in the text and `I` in the formats, so KAIJU takes either.
- How long the pull-out is comes from a parameter on the control and from KAIJU's own setting here. The control can also use 60 degrees; KAIJU draws 45.
- `E` isn't read, because a parameter decides whether it's a lead or threads per inch.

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
| Mazak | `G92`, or `G292` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
