# OD/ID turning, single pass - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G90`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.turn_cycle_haas`  
**Cycle files:** `turn_cycle_haas`  
**KAIJU support:** Simulated

![One rectangle: rapid in, feed along Z, feed out, rapid back.](boxTurning.svg)

**Steps and makers:** [Box turning](../../library/turning/boxTurning.md), [Box turning, taper](../../library/turning/boxTurningTaper.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 354. [All manuals](../../library/manuals.md)

## What the machine does

One turning pass: rapid to X, feed along Z, feed back out, rapid to the start. Each later line with a new X or Z makes another pass. With I it cuts a taper.

## Words

| Word | Meaning |
| --- | --- |
| X | End X |
| Z | End Z |
| I | Taper: X at the start less X at the end, as a radius |
| F | Feed |
| E | Feed, instead of F |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The taper is I, where FANUC has R.
- E gives the feed instead of F, and stays on for later passes.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X62. Z2.
G90 X56. Z-40. I-1. F0.25
X52.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G90` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
