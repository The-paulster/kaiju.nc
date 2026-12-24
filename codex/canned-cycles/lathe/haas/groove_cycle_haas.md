# OD/ID peck grooving - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_haas`  
**Cycle files:** `groove_cycle_haas`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 338. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the side down to X, I at a time. With Z it steps along by K and does it again, down to the last groove at Z.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth |
| Z | Where the last cut is |
| I | Size of every peck along X, as a radius |
| K | Step along Z |
| D | How far it moves away from the wall at the bottom |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- I is a radius here, unlike in G74.
- The back-off after a peck is Setting 22 on the machine, and the chip-break retract in KAIJU's machine settings.
- The manual doesn't say where the tool ends. KAIJU goes back to the start, as FANUC does.
- With D but without Z, KAIJU moves the tool away to Z+, as in the figure.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X42. Z-10.
G75 X30. Z-16. I4. K3. F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G75` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
