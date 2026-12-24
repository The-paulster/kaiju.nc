# Face tapping - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_tap_cycle_haas`  
**Cycle files:** `face_tap_cycle_haas`  
**KAIJU support:** Simulated

![The spindle and Z are locked together, so the tap follows its thread exactly in and out.](rigidTapping.svg)

**Steps and makers:** [Rigid tapping](../../library/holes/rigidTapping.md), [Tapping, right hand](../../library/holes/tapping.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 349. [All manuals](../../library/manuals.md)

## What the machine does

Taps in the center line with the main spindle turning. The tap feeds to Z, the spindle turns the other way, and the tap feeds back to R.

## Words

| Word | Meaning |
| --- | --- |
| Z | Bottom of the hole |
| R | Where the feed starts |
| J | How many times faster it comes out |
| F | Lead |
| L | Number of holes, with U or W the distance between them |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- F is the lead of the thread, with G99.
- J makes the way out faster, as Setting 130 does. KAIJU follows J, but not Setting 130.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X0. Z10.
G84 Z-12. R5. F1.25
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G84` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
