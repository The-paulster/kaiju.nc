# Side tapping - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_tap_cycle_mazak`  
**Cycle files:** `side_tap_cycle_mazak`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-41. [All manuals](../../library/manuals.md)

## What the machine does

Taps along X into the side: feeds in to the depth, reverses the tap and feeds back out to R.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| F | Feed |
| K | Number of holes, in the standard mode |
| L | Number of holes, in the T32 mode |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- The feed must match the pitch of the tap.
- The number of holes is `K` in the control's standard mode and `L` in its T32 mode. KAIJU reads either.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G88 X30. R-2. P.2 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G88`, or `G288` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
