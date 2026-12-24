# Peck drilling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Mill  
**Entry ID:** `cycle.peck_cycle_haas`  
**Cycle files:** `peck_cycle_haas`  
**KAIJU support:** Simulated (G17)

![Full retract pecks that get smaller by J each time, but never smaller than K.](peckShrinking.svg)

**Steps and makers:** [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 359. [All manuals](../../library/manuals.md)

## What the machine does

Drills in pecks, back up to R after each one. With `Q` every peck is the same. With `I`, `J` and `K` the first peck is `I`, each one after is `J` smaller, and none is smaller than `K`.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Where drilling starts |
| Q | Size of every peck |
| I | First peck, instead of Q |
| J | How much smaller each peck gets |
| K | Smallest peck |
| P | Wait at the bottom, in seconds when written with a decimal point |
| F | Feed |

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move and Chronoblade times it. `Q` and `I` in one block: KAIJU uses `I`. Haas says not to give both. Setting 52 (retract above R) isn't followed.

In `G91`, `L` makes that many holes, each one X and Y step further. Cycles in the G18/G19 planes aren't simulated: those blocks say why, and their time is counted as unknown, never guessed.

```gcode
G17 G21 G90 G94
G0 X0. Y0. Z10.
G98 G83 X10. Y0. Z-20. R2. I8. J2. K3. F100.
X20.
G80
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G83` |

The **Haas mill (NGC)** preset binds this entry. The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
