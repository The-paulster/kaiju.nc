# Side drilling, out after each peck - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_peck_cycle_mazak`  
**Cycle files:** `side_peck_cycle_mazak`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-40. [All manuals](../../library/manuals.md)

## What the machine does

Drills along X into the side in pecks, and comes all the way out to R after each one to clear the chips. Then it goes back in at rapid to just above the last depth.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| F | Feed |
| K | Number of holes, in the standard mode |
| L | Number of holes, in the T32 mode |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- `Q` is needed in every block that pecks. Without it the tool drills straight down.
- This is the control's normal-speed pecking. The gap above the last depth is parameter F12 there and KAIJU's peck clearance here.
- The number of holes is `K` in the control's standard mode and `L` in its T32 mode. KAIJU reads either.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G87 X30. R-2. Q5000 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G87`, or `G287` with the mill-style codes (normal pecking) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
