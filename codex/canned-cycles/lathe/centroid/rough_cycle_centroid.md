# OD/ID roughing - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.rough_cycle_centroid`  
**Cycle files:** `rough_cycle_centroid`  
**KAIJU support:** Simulated

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md)  
**Source:** Centroid lathe G and M codes, PDF p. 13. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z down to the shape between lines P and Q. After a layer the tool pulls away by R at 45 degrees and goes back. Then it follows the shape once and leaves U and W as stock. With I and K the layers stay a little farther out, so that last pass has more to cut.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | Depth of cut, as a radius |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Depth of cut, in the one-line form |
| U | Stock left on X, as a radius, without a sign |
| W | Stock left on Z, without a sign |
| I | Extra stock the layers leave on X, as a radius, without a sign |
| K | Extra stock the layers leave on Z, without a sign |
| A | Angle it pulls away at; KAIJU only knows 45 |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The machine works out which side the stock is on, so U, W, I and K have no sign. KAIJU goes by where the tool starts.
- U is a radius here, also when X is a diameter.
- Without a first line, or D, the machine takes the depth of cut from parameter 43. KAIJU asks for it.
- Without R the pull-away is **G83 peck clearance** in KAIJU's machine settings.
- A other than 45 is refused.
- A hollow in the shape is refused unless its first line names both X and Z. The manual doesn't say what the machine does there, and its own example has one.
- The lines from P to Q are only the shape. The program goes on after Q.

```gcode
G21 G99
G97 S1000 M3
G0 X20. Z2.
G71 P10 Q20 D4. U0.5 W0.2 I0.5 K0.1 F0.3
N10 G0 X36.
G1 Z-10.
N20 X20.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G71` |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
