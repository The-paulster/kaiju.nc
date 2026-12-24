# Threading, single pass - FANUC system A

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.threading`  
**Cycle files:** `thread_cycle_fanuc`  
**KAIJU support:** Simulated

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

**Steps and makers:** [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 37. [All manuals](../../library/manuals.md)

## What the machine does

One thread pass: rapid to X, thread along Z, pull out, rapid back. It stays on, so each later line with a new X is another pass, until a motion code such as `G0`. With `R` the thread is tapered.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| Q | Angle the thread starts at, in thousandths of a degree |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The control pulls the tool out before the end of the thread. How far is a machine setting: KAIJU uses **Thread pull-out** from the machine page, 1 lead at 45 degrees unless you change it.
- `Q` (where around the part the thread starts) is read, but it doesn't change the drawing.
- `G92` sets coordinates in G-code systems B and C, where this cycle is `G78` or `G21`.

```gcode
G21 G18 G99
G97 S500 M3
G0 X26. Z5.
G92 X19.2 Z-20. F1.5
X18.6
X18.16
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G92` (system A), `G78` (system B), `G21` (system C) |
| Centroid | `G92` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**, **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)** (`G78`), **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G21`) and **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
