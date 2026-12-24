# Face tapping, left hand - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G184`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_left_tap_cycle_haas`  
**Cycle files:** `face_left_tap_cycle_haas`  
**KAIJU support:** Simulated

![The same moves as right-hand tapping with the spindle turning the other way.](leftTapping.svg)

**Steps and makers:** [Tapping, left hand](../../library/holes/leftTapping.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 373. [All manuals](../../library/manuals.md)

## What the machine does

The same as G84 for a left-hand thread: the spindle turns left on the way in and right on the way out.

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
G184 Z-12. R5. F1.25
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G184` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
