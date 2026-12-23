# High-speed peck drilling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Mill  
**Entry ID:** `cycle.chip_break_cycle_haas`  
**Cycle files:** `chip_break_cycle_haas`  
**KAIJU support:** Simulated (G17, G90)

![The drill stays in the hole and backs off a little after each peck, just enough to break the chip.](highSpeedPeck.svg)

**Steps and makers:** [Peck drilling, chip break](../../library/holes/highSpeedPeck.md), [Chip break, each peck smaller](../../library/holes/chipBreakShrinking.md), [Chip break, with a full retract now and then](../../library/holes/chipBreakThenClear.md)

## What the machine does

Drills in pecks, backing off a little after each one to break the chip. `Q` alone, or `I`, `J` and `K`, set the pecks as for `G83`. With `K` and `Q` together the drill goes all the way up to R after every `K` of depth.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where drilling starts |
| Q | Size of every peck |
| I | First peck, instead of Q |
| J | How much smaller each peck gets |
| K | Smallest peck, or with Q the depth between full retracts |
| P | Wait at the bottom, in seconds when written with a decimal point |
| F | Feed |

## What KAIJU draws and times

**Simulated (G17, G90).** Vision draws every move and Chronoblade times it. The small back-off is **G73 chip-break retract** on the machine page (Haas setting 22).

Not simulated yet: incremental (`G91`) cycles and cycles in the G18/G19 planes. Those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z10.
G99 G73 X10. Y0. Z-20. R2. Q3. K9. F100.
X20.
G80
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G73` |

The **Haas mill (NGC)** preset binds this entry. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
