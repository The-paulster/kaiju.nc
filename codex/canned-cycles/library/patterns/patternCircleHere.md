# Holes on a circle around the tool

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The circle's center is wherever the tool is when the block runs.](patternCircleHere.svg)

*Position over the center and start a drilling cycle with `L0`, so nothing is drilled there.*

1. Rapid to the first hole, at the angle J from +X.
2. Drill it, then rapid to the next one. Repeat for every hole.

**In KAIJU:** [Bolt hole circle - Haas](../../mill/haas/boltCircle.md) `G70`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas | `G70` | `I` radius, `J` angle, `L` holes | p. 348 |
| Anilam | `G79` | When `X` and `Y` are left out | p. 5-10 |
| Acu-Rite | `G79` | When `X` and `Y` are left out | p. 154 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 348. [All manuals](../manuals.md)
