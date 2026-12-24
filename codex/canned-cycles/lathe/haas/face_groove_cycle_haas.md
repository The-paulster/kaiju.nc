# Face peck drilling / grooving - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_haas`  
**Cycle files:** `face_groove_cycle_haas`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 335. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the face down to Z, K at a time. With X it steps over by I and does it again, down to the last cut at X. Without X it's plain peck drilling.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the last cut is |
| Z | Depth |
| I | Step along X, as a diameter |
| K | Size of every peck along Z |
| D | How far it moves away from the wall at the bottom, as a radius |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- I is a diameter here. The older SL manual calls it a radius, so on such a machine there are fewer cuts.
- The back-off after a peck is Setting 22 on the machine, and the chip-break retract in KAIJU's machine settings.
- The manual doesn't say where the tool ends. KAIJU goes back to the start, as FANUC does.
- With D but without X, KAIJU moves the tool away to X+, as in the figure.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X30. Z1.
G74 X22. Z-6. I4. K4. D0.5 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G74` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
