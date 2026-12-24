# Face tapping - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_tap_cycle_mach4`  
**Cycle files:** `face_tap_cycle_mach4`  
**KAIJU support:** Simulated

![The tap feeds in, the spindle reverses at the bottom, the tap feeds out, and the spindle starts forward again.](tapping.svg)

**Steps and makers:** [Tapping, right hand](../../library/holes/tapping.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 43. [All manuals](../../library/manuals.md)

## What the machine does

Taps into the face. The tap feeds to Z, the spindle turns the other way, and the tap feeds back to R.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts |
| P | Wait at the bottom, in seconds |
| L | Number of holes |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is taken as a place, and on a side hole as a diameter, because every example in the manual uses it that way. Its list of words says it is a distance, as a radius.
- P is a wait in seconds.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X0 Z5.
G84 Z-15. R2. P0.5 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G84` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
