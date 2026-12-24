# Facing roughing - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_rough_cycle_centroid`  
**Cycle files:** `face_rough_cycle_centroid`  
**KAIJU support:** Simulated

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

**Steps and makers:** [Roughing along X](../../library/turning/roughingAlongX.md)  
**Source:** Centroid lathe G and M codes, PDF p. 14. [All manuals](../../library/manuals.md)

## What the machine does

The same as G71, but the layers go along X: each one is W deep in Z. At the end the tool follows the shape once and leaves U and W as stock.

## Words

First line:

| Word | Meaning |
| --- | --- |
| W | Depth of cut |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Depth of cut, in the one-line form |
| U | Stock left on X, as a diameter, without a sign |
| W | Stock left on Z, without a sign |
| I | Extra stock the layers leave on X, as a radius, without a sign |
| K | Extra stock the layers leave on Z, without a sign |
| A | Angle it pulls away at; KAIJU only knows 45 |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The machine works out which side the stock is on, so U, W, I and K have no sign. KAIJU goes by where the tool starts.
- U is a diameter here when X is one, unlike in G71.
- Without a first line, or D, the machine takes the depth of cut from parameter 43. KAIJU asks for it.
- Without R the pull-away is **G83 peck clearance** in KAIJU's machine settings.
- A other than 45 is refused.
- A hollow in the shape is refused unless its first line names both X and Z. The manual doesn't say what the machine does there, and its own example has one.
- The lines from P to Q are only the shape. The program goes on after Q.

```gcode
G21 G99
G97 S1000 M3
G0 X62. Z2.
G72 W3. R1.
G72 P10 Q20 U0.4 W0.1 F0.2
N10 G0 Z-6.
G1 X40.
N20 Z2.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G72` |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
