# Pattern roughing - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.repeat_shape_cycle_centroid`  
**Cycle files:** `repeat_shape_cycle_centroid`  
**KAIJU support:** Simulated

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

**Steps and makers:** [Roughing by repeating the shape](../../library/turning/patternRepeating.md)  
**Source:** Centroid lathe G and M codes, PDF p. 16. [All manuals](../../library/manuals.md)

## What the machine does

Follows the whole shape several times, a little closer each time, until only U and W are left for finishing. It suits castings that already have the shape.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | How much farther out in X the first pass is than the last, as a radius |
| W | How much farther out in Z the first pass is than the last |
| R | Number of passes |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Number of passes, in the one-line form |
| I | How much farther out in X the first pass is than the last, as a radius |
| K | How much farther out in Z the first pass is than the last |
| U | Stock left on X, as a radius, without a sign |
| W | Stock left on Z, without a sign |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The machine works out which side the stock is on, so U, W, I and K have no sign. KAIJU goes by where the tool starts.
- U is a radius here, also when X is a diameter.
- The passes are evenly spaced.
- The lines from P to Q are only the shape. The program goes on after Q.

```gcode
G21 G99
G97 S1000 M3
G0 X60. Z5.
G73 U6. W3. R2
G73 P10 Q20 U0.5 W0.2 F0.3
N10 G0 X30. Z2.
G1 Z-20.
N20 X50.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G73` |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
