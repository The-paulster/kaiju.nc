# Threading, one pass, one or more starts - Syntec

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_cycle_syntec`  
**Cycle files:** `thread_cycle_syntec`  
**KAIJU support:** Simulated

![The same thread is cut again from another angle of the spindle, so two or more grooves run side by side.](threadMultiStart.svg)

**Steps and makers:** [Thread with several starts](../../library/threading/threadMultiStart.md), [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md)  
**Source:** Syntec lathe programming guide, PDF p. 31, where it is `G21`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts one thread pass: rapid in, thread along Z, pull out near the end, then rapid out and back. With `H` it does this once for every thread side by side, each from its own angle of the spindle. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| F | Pitch, from one thread to the next |
| H | Number of threads side by side |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- With `H`, `F` is the pitch from one thread to the next, and the lead is `F` times `H`.
- `E`, threads per inch, isn't read: write `F`.
- The code depends on the control's code type: `G92` in A, `G78` in B, `G21` in C.
- The control pulls out by parameter 4043 at the angle in 4018. KAIJU uses its own length, counted in pitches, at 45 degrees.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z70.
G92 X39. Z20. H3 F2.5
X38.3
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Syntec | `G92` (code type A), `G78` (code type B), `G21` (code type C) |

Presets with this cycle: **Syntec lathe, code type A**, **Syntec lathe, code type B** (`G78`) and **Syntec lathe, code type C** (`G21`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
