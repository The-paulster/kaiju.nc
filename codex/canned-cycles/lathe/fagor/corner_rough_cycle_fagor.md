# Roughing up to a slope or shoulder along Z - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G81`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.corner_rough_cycle_fagor`  
**Cycle files:** `corner_rough_cycle_fagor`  
**KAIJU support:** Simulated

![No written shape: just the two corners of the area. Fillets, chamfers and slopes are optional.](cornerRoughing.svg)

**Steps and makers:** [Rough out a corner](../../library/turning/cornerRoughing.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 168. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z up to a straight line between two points, X Z and Q R. The line can be a slope, a shoulder or a plain diameter. After each layer the tool follows the slope up to the layer before, or pulls away by D at 45 degrees, and rapids back. Then it follows the slope once more and leaves L and M as stock.

## Words

| Word | Meaning |
| --- | --- |
| X | First point of the slope |
| Z | First point of the slope |
| Q | Last point of the slope along X |
| R | Last point of the slope along Z |
| C | Largest depth of a pass, as a radius; all passes are the same |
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
G0 X51. Z2. F0.3
G81 X20. Z0 Q40. R-20. C5. L0.5 M0.2 F0.2 H0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G81` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
