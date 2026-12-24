# Side tapping, live tool, left hand - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G196`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_left_tap_cycle_haas`  
**Cycle files:** `side_left_tap_cycle_haas`  
**KAIJU support:** Simulated

![The same moves as right-hand tapping with the spindle turning the other way.](leftTapping.svg)

**Steps and makers:** [Tapping, left hand](../../library/holes/leftTapping.md), [Holes in the side of the part](../../library/turning/liveToolSide.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 375. [All manuals](../../library/manuals.md)

## What the machine does

The same as G195 for a left-hand thread.

## Words

| Word | Meaning |
| --- | --- |
| X | Bottom of the hole, as a diameter |
| R | Where the feed starts, as a diameter |
| J | How many times faster it comes out |
| E | Speed the tap spins at to throw off chips after each hole; not timed |
| F | Lead |
| L | Number of holes, with U or W the distance between them |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R and X are diameters, and R is a place, not a distance as on a FANUC lathe.
- F is the lead of the thread, with G99.
- J makes the way out faster, as Setting 130 does. KAIJU follows J, but not Setting 130.
- E is a speed that spins chips off the tap after each hole. KAIJU doesn't count that time.
- Without R it starts from where the tool is.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G196 X40. R54. F1.
Z-20.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G196` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
