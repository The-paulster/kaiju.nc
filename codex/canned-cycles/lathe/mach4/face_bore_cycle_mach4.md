# Face boring, out at twice the feed - Mach4

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G85`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_bore_cycle_mach4`  
**Cycle files:** `face_bore_cycle_mach4`  
**KAIJU support:** Simulated

![The tool feeds in at one rate and comes out at another, usually faster.](boringFastOut.svg)

**Steps and makers:** [Bore or ream, feed out at its own feed](../../library/holes/boringFastOut.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Mach4 lathe G-code manual, PDF p. 45. [All manuals](../../library/manuals.md)

## What the machine does

Feeds in to Z and comes back out to R at twice the feed.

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
G0 X20. Z5.
G85 Z-20. R2. F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mach4 | `G85` |

Presets with this cycle: **Mach4 lathe**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
