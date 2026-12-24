# Roughing along Z, to a shape - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G68`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along Z, with hollows](../../library/turning/roughingPockets.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 154. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z up to a written shape. Hollows come after the rest, each in layers of its own. Then it can follow the shape once more, and finish at H.

| Word | Meaning |
| --- | --- |
| X, Z | First point of the shape |
| C | Depth of each pass |
| D | How far it pulls away at 45 degrees; without D it follows the shape |
| L | Stock left on X, as a radius |
| M | Stock left on Z |
| K | Feed going down into a hollow |
| F | Feed of the last roughing pass, which is left out without F |
| H | Feed of the finishing pass; without H there is none |
| S, E | First and last line of the shape |
| Q | Program with the shape, if it isn't in this one |

## Why KAIJU doesn't support it

- **It names the shape with `S` and `E`.** `S100 E200` means the shape runs from line `N100` to line `N200`. KAIJU's cycles look for `P` and `Q`, and read `S` as a spindle speed.
- **The first point isn't in the shape.** It's the `X` and `Z` of the cycle's own line.
- **The shape can use codes only Fagor has:** `G36` rounds a corner, `G39` chamfers it, and `G06`, `G08` and `G09` give an arc in other ways.
- **More can be involved than one shape.** A `G00` can start a second one, for the raw part, and `Q` can name another program that holds the shape.
- **It depends on the tool.** The control changes the shape where the tool from its tool table doesn't fit, and KAIJU doesn't have that table.

A cycle file of your own can't draw it yet either, for the same reasons.

## What you see instead

Vision says that KAIJU doesn't know `G68` on this machine and draws the rest of the line as a plain move to its X and Z. The cycle's own moves are missing, and Chronoblade leaves out their time. It also takes `S` as the spindle speed and `C` as the C axis, so don't rely on the times after this line either.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X60. Z5. F0.3
G68 X20. Z0 C2. D1. L0.5 M0.1 F0.2 H0.1 S100 E200
G0 X100. Z100.
M30
N100 G1 Z-15.
X40. Z-25.
N200 Z-40.
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G68` (8055 T) |
