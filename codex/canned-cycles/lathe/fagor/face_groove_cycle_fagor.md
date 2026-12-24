# Grooving into the face - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G89`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_fagor`  
**Cycle files:** `face_groove_cycle_fagor`  
**KAIJU support:** Simulated

![Full-width plunges first, with ridges left between them, then the ridges are cleared.](grooveMultiPlunge.svg)

**Steps and makers:** [Wide groove in separate plunges](../../library/turning/grooveMultiPlunge.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 202. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a groove into the face with plunges next to each other. Each one feeds straight in to R, waits for K and rapids out, then the tool moves along X by C or a little less. It ends where it started.

## Words

| Word | Meaning |
| --- | --- |
| X | First corner of the groove |
| Z | First corner of the groove |
| Q | Other side of the groove along X |
| R | Bottom of the groove along Z |
| C | Largest step along X, as a radius; KAIJU takes the cutter to be this wide |
| D | How far above the part it starts |
| K | Wait at the bottom of every cut, in hundredths of a second |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The machine knows the width of the cutter from its tool table. KAIJU doesn't, and takes it to be C, so the last plunge is C short of Q.
- Without C the machine uses the width of the cutter. KAIJU asks for C.
- C is a radius.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z10.
G89 X20. Z0 Q40. R-5. C4. D1. K20 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G89` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
