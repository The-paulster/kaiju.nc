# Roughing up to a slope or shoulder along X - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G82`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.corner_face_cycle_fagor`  
**Cycle files:** `corner_face_cycle_fagor`  
**KAIJU support:** Simulated

![No written shape: just the two corners of the area. Fillets, chamfers and slopes are optional.](cornerRoughing.svg)

**Steps and makers:** [Rough out a corner](../../library/turning/cornerRoughing.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 172. [All manuals](../../library/manuals.md)

## What the machine does

The same as G81, but the layers go along X: each one is C deep in Z, up to a straight line between X Z and Q R. The tool goes back to where it started at the end.

## Words

| Word | Meaning |
| --- | --- |
| X | First point of the slope |
| Z | First point of the slope |
| Q | Last point of the slope along X |
| R | Last point of the slope along Z |
| C | Largest depth of a pass along Z; all passes are the same |
| D | How far it pulls away at 45 degrees; without D it follows the slope |
| L | Stock left on X, as a radius |
| M | Stock left on Z |
| F | Feed of the last roughing pass, which is left out without F |
| H | Feed of the finishing pass; without H there is none |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- KAIJU makes all passes the same depth, never more than C.
- F is the feed of the last roughing pass only: the other passes run at the feed from before the cycle, and without F there is no last pass. After the cycle the feed is the one from before.
- The finishing pass at H is made only when H is given.
- D is taken as a radius, as in the figure.
- With D0 the tool goes straight back over the pass it just cut.
- KAIJU also reads M as a machine code. In Trace, a stock of M2. ends the program at the cycle.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X64. Z15.2 F0.3
G82 X60. Z0 Q20. R10. C5. L0.5 M0.2 F0.2 H0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G82` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
