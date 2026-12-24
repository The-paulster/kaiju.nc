# Threading, one pass - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_cycle_mitsubishi`  
**Cycle files:** `thread_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

**Steps and makers:** [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 376, where it is `G78`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts one thread pass: rapid in, thread along Z, pull out near the end, then rapid out and back. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| I | The same as R, in the special format |
| Q | Angle the thread starts at, in degrees |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The code depends on the control's code list: `G92` in lists 2, 4 and 6, `G78` in lists 3, 5 and 7.
- `I` works on controls set to the special format, parameter 1265 bit 1. The usual word is `R`.
- How long the pull-out is comes from parameter 8014 on the control and from KAIJU's own setting here. The angle is always 45 degrees.
- `E`, threads per inch, isn't read: write the lead with `F`.
- `Q` only turns the start of the thread, so it changes nothing in the picture.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X26. Z5.
G92 X19. Z-20. I-1. Q90. F1.5
X18.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G92` (code lists 2, 4, 6), `G78` (code lists 3, 5, 7) |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)** (`G78`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
