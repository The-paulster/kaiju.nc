# Roughing up to an arc along Z - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.arc_rough_cycle_fagor`  
**Cycle files:** `arc_rough_cycle_fagor`  
**KAIJU support:** Simulated

![No written shape: just the two corners of the area. Fillets, chamfers and slopes are optional.](cornerRoughing.svg)

**Steps and makers:** [Rough out a corner](../../library/turning/cornerRoughing.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 179. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z up to an arc from X Z to Q R. I and K give the center of the arc from its first point. After each layer the tool follows the arc up to the layer before, or pulls away by D at 45 degrees. Then it follows the whole arc once and leaves L and M as stock.

## Words

| Word | Meaning |
| --- | --- |
| X | First point of the arc |
| Z | First point of the arc |
| Q | Last point of the arc along X |
| R | Last point of the arc along Z |
| I | From the first point to the center along X, as a radius |
| K | From the first point to the center along Z |
| C | Largest depth of a pass, as a radius; all passes are the same |
| D | How far it pulls away at 45 degrees; without D it follows the arc |
| L | Stock left on X, as a radius |
| M | Stock left on Z |
| F | Feed of the last roughing pass, which is left out without F |
| H | Feed of the finishing pass; without H there is none |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The arc is the shorter one between the two points, and KAIJU works out from I and K which way it goes.
- An arc that turns back along X or Z is refused, because it would leave a hollow.
- I and K are radii.
- KAIJU makes all passes the same depth, never more than C.
- F is the feed of the last roughing pass only: the other passes run at the feed from before the cycle, and without F there is no last pass. After the cycle the feed is the one from before.
- The finishing pass at H is made only when H is given.
- D is taken as a radius, as in the figure.
- KAIJU also reads M as a machine code. In Trace, a stock of M2. ends the program at the cycle.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X44. Z2. F0.3
G84 X20. Z0 Q40. R-10. I0 K-10. C4. D1. F0.2 H0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G84` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
