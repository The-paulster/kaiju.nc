# Turning, one box - Mazak

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G90`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.turn_cycle_mazak`  
**Cycle files:** `turn_cycle_mazak`  
**KAIJU support:** Simulated

![One rectangle: rapid in, feed along Z, feed out, rapid back.](boxTurning.svg)

**Steps and makers:** [Box turning](../../library/turning/boxTurning.md), [Box turning, taper](../../library/turning/boxTurningTaper.md)  
**Source:** Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-2. [All manuals](../../library/manuals.md)

## What the machine does

Moves at rapid to the diameter, turns along Z, feeds back out to where X started and goes back at rapid. Until a motion code such as `G0` comes, every new line with X or Z makes the box again.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| R | Taper: X at the start less X at the end, as a radius |
| I | The same as R |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The manual names the taper `R` in the text and `I` in the formats, so KAIJU takes either.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X62. Z2.
G90 X56. Z-40. I-2. F0.25
X52.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mazak | `G90`, or `G290` with the mill-style codes |

Presets with this cycle: **Mazak lathe, EIA/ISO (Matrix, series T codes)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
