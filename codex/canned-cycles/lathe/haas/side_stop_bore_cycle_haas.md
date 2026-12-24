# Side boring, spindle stop - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G246`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_stop_bore_cycle_haas`  
**Cycle files:** `side_stop_bore_cycle_haas`  
**KAIJU support:** Simulated

![The spindle stops at the bottom and the tool rapids out.](stopBoring.svg)

**Steps and makers:** [Bore, stop, rapid out](../../library/holes/stopBoring.md), [Holes in the side of the part](../../library/turning/liveToolSide.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 390. [All manuals](../../library/manuals.md)

## What the machine does

A live tool feeds in to X, stops turning, and rapids out.

## Words

| Word | Meaning |
| --- | --- |
| X | Bottom of the hole, as a diameter |
| R | Where the feed starts, as a diameter |
| F | Feed |
| L | Number of holes, with U or W the distance between them |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R and X are diameters, and R is a place, not a distance as on a FANUC lathe.
- KAIJU doesn't count the time the spindle takes to stop and start.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G246 X40. R54. F0.1
Z-20.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G246` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
