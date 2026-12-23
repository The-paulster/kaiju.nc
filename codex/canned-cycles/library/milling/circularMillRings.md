# Circular pocket in rings

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Circles that grow by the same step until the finished radius.](circularMillRings.svg)

1. Arc out from the center and cut the first circle, radius I.
2. Move out by Q and cut the next circle. Repeat until the radius is K.
3. Arc back to the center.

To clear the whole pocket, make `I` and `Q` smaller than the cutter diameter.

**In KAIJU:** [Circular pocket milling, CW - Haas](../../mill/haas/circularPocketCw.md) `G12`, [Circular pocket milling, CCW - Haas](../../mill/haas/circularPocketCcw.md) `G13`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas | `G12`, `G13` | `I` first radius, `Q` step, `K` finished radius | p. 320-321 |
| Mach4 | `G12`, `G13` | `Q` start radius, `P` step | PDF p. 15 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 320-321. [All manuals](../manuals.md)
