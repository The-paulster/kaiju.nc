# Threading the face in passes - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_thread_cycle_fagor`  
**Cycle files:** `face_thread_cycle_fagor`  
**KAIJU support:** Simulated

![The tool feeds toward the center in step with the spindle, so the thread is a spiral on the face of the part.](faceThreading.svg)

**Steps and makers:** [Thread on the face (scroll)](../../library/threading/faceThreading.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed on both sides in turn, shrinking passes](../../library/threading/infeedAlternate.md), [Thread with several starts](../../library/threading/threadMultiStart.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 193. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a spiral thread on the face, from X Z to Q R, in passes until it is I deep in Z. B, E, L, H, A, V and D work as in G86: the first pass is B deep, later ones are thinner, and the last one takes L.

## Words

| Word | Meaning |
| --- | --- |
| X | First point of the thread |
| Z | First point of the thread |
| Q | Last point of the thread along X |
| R | Last point of the thread along Z |
| I | Height of the thread; positive cuts towards Z- |
| B | First cut; negative cuts this much every pass |
| E | Smallest cut |
| D | How far above the thread it moves back |
| L | Stock for the last pass; negative goes straight in, 0 repeats |
| C | Pitch; positive along the taper, negative along X |
| J | Where it pulls out, before the end along X; negative ends at the last point |
| A | Angle it moves in at, 30 without A; negative alternates sides |
| H | Side it comes from: 0 straight, 1 or 3 one side, 2, 4 or 5 alternating |
| V | Number of starts |
| W | Angle of the spindle for the thread's start |
| K | Place an old thread was measured, with W its angle |
| M | How much the pitch changes every turn |
| U | 1 cuts only a part of a thread, which KAIJU does not run |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- I is positive when the thread goes in toward Z-.
- J is measured along X, as a radius. The figure shows it so; the text says Z.
- C is the pitch along the slope; a negative C is the pitch along X.
- W and K don't change the moves, and U1 is refused.
- The manual doesn't say where the tool ends. KAIJU goes back to the first point, D in front of it.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X10. Z5.
G87 X20. Z0 Q60. R0 I1. B0.5 E0.1 D1. L0.1 C2. J1.5 A30.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G87` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
