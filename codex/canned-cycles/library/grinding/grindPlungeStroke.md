# Plunge grinding with a side-to-side stroke

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel swings a little along the part while it goes in, so its marks don't line up.](grindPlungeStroke.svg)

*The stock and the stroke are drawn much larger than they are.*

1. Rapid to Z and toward the part.
2. Start swinging along Z by EZ, at the rate EO.
3. Feed in at the same time, slower at each stage.
4. At size, keep swinging for ET without moving in.
5. Back off by EK, then rapid out.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM Flexium+ grinder | `G204` | `EZ` stroke, `EO` swings per minute; `EZ` and `P` in the first line for several plunges | p. 70 |
| NUM Flexium+ grinder | `G205` | The same inside a bore | p. 100 |
| Siemens 802D sl grinder | `CYCLE410` | Optional: `OSW` stroke, `F_OSCILL` its feed | p. 171 |

Drawn by KAIJU from the description in NUM Flexium+ Cylindrical Grinding manual, M00049EN-01, p. 70. [All manuals](../manuals.md)
