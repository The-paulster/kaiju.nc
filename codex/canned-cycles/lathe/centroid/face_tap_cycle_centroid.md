# Face tapping - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_tap_cycle_centroid`  
**Cycle files:** `face_tap_cycle_centroid`  
**KAIJU support:** Simulated

![The tap feeds in, the spindle reverses at the bottom, the tap feeds out, and the spindle starts forward again.](tapping.svg)

**Steps and makers:** [Tapping, right hand](../../library/holes/tapping.md), [Rigid tapping](../../library/holes/rigidTapping.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Centroid lathe G and M codes, PDF p. 22. [All manuals](../../library/manuals.md)

## What the machine does

Taps on the center line. The tap feeds to Z, the spindle turns the other way, and the tap feeds back to R.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts |
| Q | Lead of the thread, for rigid tapping; needed in every line |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- With rigid tapping Q is the lead, and every line needs its own Q. Without Q the feed and the speed give the lead.
- Left-hand tapping, set with M29 P1, makes the same moves.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G99
G97 S1000 M3
G0 X0 Z5.
G84 Z-15. R2. F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G84` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
