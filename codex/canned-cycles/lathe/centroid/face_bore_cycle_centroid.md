# Face boring, out at the feed - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G85`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_bore_cycle_centroid`  
**Cycle files:** `face_bore_cycle_centroid`  
**KAIJU support:** Simulated

![The tool feeds in and feeds back out with the spindle turning, so it leaves no line in the bore.](boring.svg)

**Steps and makers:** [Bore or ream, feed out](../../library/holes/boring.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Centroid lathe G and M codes, PDF p. 22. [All manuals](../../library/manuals.md)

## What the machine does

Feeds in to Z and feeds back out to R, at the same feed.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where the feed starts |
| F | Feed |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G99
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
| Centroid | `G85` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
