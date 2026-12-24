# Side peck drilling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G243`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_peck_cycle_haas`  
**Cycle files:** `side_peck_cycle_haas`  
**KAIJU support:** Simulated

![Three stages of a G83 hole: each peck feeds down by Q, rapids back to R, then rapids down to just above the last depth.](peckDrilling.svg)

**Steps and makers:** [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md), [Holes in the side of the part](../../library/turning/liveToolSide.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 386. [All manuals](../../library/manuals.md)

## What the machine does

A live tool feeds into the side one peck at a time and rapids back to R after each one to clear the chips. With Q every peck is the same. With I, J and K the first is I, each later one is J smaller, and none is smaller than K.

## Words

| Word | Meaning |
| --- | --- |
| X | Bottom of the hole, as a diameter |
| R | Where the feed starts, as a diameter |
| Q | Size of every peck, as a radius |
| I | First peck, instead of Q, as a radius |
| J | How much smaller each peck gets, as a radius |
| K | Smallest peck, as a radius |
| P | Wait at the bottom, in seconds when written with a decimal point |
| F | Feed |
| L | Number of holes, with U or W the distance between them |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R and X are diameters, and R is a place, not a distance as on a FANUC lathe.
- The manual doesn't say how pecks are measured. KAIJU takes Q, I, J and K as a radius, the real depth, as FANUC does.
- How far above the last depth the rapid move stops is Setting 22 on the machine, and the peck clearance in KAIJU's machine settings.
- Setting 52 lets the drill go past R to clear chips. KAIJU counts it as 0.
- If a line changes from I to Q while the cycle is on, KAIJU keeps using I. Put G80 before it.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G243 X30. R54. I6. J2. K3. F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G243` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
