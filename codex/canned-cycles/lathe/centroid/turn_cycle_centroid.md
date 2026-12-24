# OD/ID turning, one pass - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G90`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.turn_cycle_centroid`  
**Cycle files:** `turn_cycle_centroid`  
**KAIJU support:** Simulated

![One rectangle: rapid in, feed along Z, feed out, rapid back.](boxTurning.svg)

**Steps and makers:** [Box turning](../../library/turning/boxTurning.md), [Box turning, last bit back at feed](../../library/turning/boxTurningShortReturn.md), [Box turning, taper](../../library/turning/boxTurningTaper.md)  
**Source:** Centroid lathe G and M codes, PDF p. 22. [All manuals](../../library/manuals.md)

## What the machine does

One turning pass: rapid to X, feed along Z, feed back out, rapid to the start. Each later line with a new X or Z makes another pass. With P the tool goes in at the feed too, and feeds over the last P of the way back.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| P | Length of the way back that is cut at feed; with P it goes in at feed too |
| L | Wait at the end of the cut, in seconds |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is the taper, as a radius.
- L is a wait at the end of the cut, in seconds.

```gcode
G21 G99
G97 S1000 M3
G0 X50. Z2.
G90 X40. Z-30. P5. F0.2
X36.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G90` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
