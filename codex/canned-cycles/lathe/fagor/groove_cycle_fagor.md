# Grooving into the side - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_fagor`  
**Cycle files:** `groove_cycle_fagor`  
**KAIJU support:** Simulated

![Full-width plunges first, with ridges left between them, then the ridges are cleared.](grooveMultiPlunge.svg)

**Steps and makers:** [Wide groove in separate plunges](../../library/turning/grooveMultiPlunge.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 200. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a groove into the side with plunges next to each other. Each one feeds straight down to Q, waits for K and rapids out, then the tool moves along by C or a little less. It ends where it started.

## Words

| Word | Meaning |
| --- | --- |
| X | First corner of the groove |
| Z | First corner of the groove |
| Q | Bottom of the groove along X |
| R | Other side of the groove along Z |
| C | Largest step along Z; KAIJU takes the cutter to be this wide |
| D | How far above the part it starts, as a radius |
| K | Wait at the bottom of every cut, in hundredths of a second |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The machine knows the width of the cutter from its tool table. KAIJU doesn't, and takes it to be C, so the last plunge is C short of R.
- Without C the machine uses the width of the cutter. KAIJU asks for C.
- C and the wait count the same at every plunge; K20 is a fifth of a second.
- X Z and Q R are the corners of the groove, so R is its far side, not where the last plunge is.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z5.
G88 X40. Z-10. Q30. R-20. C4. D1. K20 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G88` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
