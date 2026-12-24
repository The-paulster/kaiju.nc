# Roughing along Z, to a shape - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.rough_cycle_mitsubishi`  
**Cycle files:** `rough_cycle_mitsubishi`  
**KAIJU support:** Simulated

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along Z, with hollows](../../library/turning/roughingPockets.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 386. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z, each one `U` deep, down to the shape between line P and line Q. With `H0` the tool pulls away at 45 degrees after a layer and follows the shape once at the end. With `H1` it follows the shape after every layer, so it can clear hollows, and leaves out the last pass. Then it goes straight back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | Depth of cut, as a radius |
| R | How far the tool pulls away after a layer |
| H | 1 when the shape has hollows, 0 when it has none |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| F | Feed |
| D | Depth of cut, as a radius, in the special format |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The last layer takes what is left, so it can be thinner than `U`. The control can skip a very thin one (parameter 8016).
- The tool first goes above the shape's first point, level with its last one, and the layers count from there. With parameter 1271 bit 5 at 1 the control counts them from where the tool is.
- The stock goes on the side the tool starts from, whatever the sign of `U` and `W`. A control with parameter 1273 bit 2 at 1 follows the signs instead.
- Without `H`, KAIJU takes `H0`. `H0` leaves a hollow for the last pass, which then cuts it in one go; `H1` clears it layer by layer.
- With `H1` the tool pulls away along Z. With parameter 1272 bit 0 at 1 the control does it along X.
- In the special one-line format, `D` is the depth of cut. The pull-away is then a parameter on the control, and KAIJU's chip-break retract here.
- `A`, a shape in another program, isn't read.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X44. Z4.
G71 U4. R1. H0
G71 P10 Q20 U1. W0.2 F0.3
N10 G0 X24. Z2.
G1 Z-10.
N20 X40.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G71` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
