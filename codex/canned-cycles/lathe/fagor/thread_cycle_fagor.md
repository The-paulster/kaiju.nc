# Threading along Z in passes - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G86`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.thread_cycle_fagor`  
**Cycle files:** `thread_cycle_fagor`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed on both sides in turn, shrinking passes](../../library/threading/infeedAlternate.md), [Infeed beside the center line](../../library/threading/infeedBesideCenter.md), [Infeed along one side, equal passes](../../library/threading/infeedOneSideEven.md), [Infeed on both sides in turn, equal passes](../../library/threading/infeedAlternateEven.md), [Infeed straight in](../../library/threading/infeedStraight.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md), [Thread with several starts](../../library/threading/threadMultiStart.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 187. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a thread from X Z to Q R in passes until it is I deep. The first pass is B deep and later ones are thinner, but never thinner than E. A negative B cuts B every time. The last pass takes the stock L, and J is where the tool starts to pull out.

## Words

| Word | Meaning |
| --- | --- |
| X | First point of the thread |
| Z | First point of the thread |
| Q | Last point of the thread along X |
| R | Last point of the thread along Z |
| I | Height of the thread, as a radius; negative for an inside thread |
| B | First cut, as a radius; negative cuts this much every pass |
| E | Smallest cut, as a radius |
| D | How far above the thread it moves back, as a radius |
| L | Stock for the last pass, as a radius; negative goes straight in, 0 repeats |
| C | Pitch; positive along the taper, negative along Z |
| J | Where it pulls out, before the end along Z; negative ends at the last point |
| A | Angle it moves in at, 30 without A; negative alternates sides |
| H | Side it comes from: 0 straight, 1 or 3 one side, 2, 4 or 5 alternating |
| V | Number of starts |
| W | Angle of the spindle for the thread's start |
| K | Place an old thread was measured, with W its angle |
| M | How much the pitch changes every turn |
| U | 1 cuts only a part of a thread, which KAIJU does not run |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- H picks how the tool moves in: H0 straight, H1 and H3 along one side, H2, H4 and H5 changing sides. A is the angle, 30 degrees if it isn't given, and a negative A means H5.
- C is the pitch along the slope; a negative C is the pitch along Z.
- V is the number of starts. KAIJU cuts them one after another, each with C as its lead. W and K, the angle and place for cutting an old thread again, don't change the moves.
- With M the pitch changes every turn. KAIJU draws the thread right and times it with the average pitch.
- U1, which cuts only a part of a thread, is refused.
- The manual doesn't say where the tool ends. KAIJU goes back in front of the thread, D above it.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X30. Z5.
G86 X20. Z0 Q20. R-20. I1. B0.5 E0.1 D1. L0.1 C1.5 J1.5 A30.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G86` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
