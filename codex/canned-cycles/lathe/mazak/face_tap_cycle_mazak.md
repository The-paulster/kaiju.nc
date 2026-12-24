# Face tapping - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_tap_cycle_mazak`  
**Cycle files:** `face_tap_cycle_mazak`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-41. [All manuals](../../library/manuals.md)

## What the machine does

Taps along Z into the face: feeds in to the depth, reverses the tap and feeds back out to R.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| F | Feed |
| K | Number of holes, in the standard mode |
| L | Number of holes, in the T32 mode |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- The feed must match the pitch of the tap.
- The number of holes is `K` in the control's standard mode and `L` in its T32 mode. KAIJU reads either.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z5.
G84 Z-18. R-3. P.2 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G84`, or `G284` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
