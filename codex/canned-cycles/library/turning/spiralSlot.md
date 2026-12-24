# Spiral slot around a shaft

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven end mill feeds along the part while the part turns, so the slot winds around it. Each pass goes deeper.](spiralSlot.svg)

1. Turn the part to the start angle C1 and move the tool to the depth of the first pass.
2. Feed to Z2 while the part turns one time for each pitch F1. The tool eases in over P and out over K.
3. Go back along the part, then repeat deeper until the depth U.

The passes get smaller by the factor E, down to 0.5 mm. The slot is as wide as the end mill.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain CNC PILOT | `G798` | `Z1 Z2` ends, `F1` pitch, `U` depth, `I` largest pass, `E` how fast the passes shrink, `P K` ramps | p. 396 |

Drawn by KAIJU from the description in Heidenhain CNC PILOT 640 manual, 12/2019, p. 396. [All manuals](../manuals.md)
