# Any-shape pocket, outline then zigzag

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes around the shape first, then clears the middle back and forth, and ends with a finish pass.](pocketZigzagAnyShape.svg)

1. Feed down by Q at the start point X Y. Drill there first if the cutter can't plunge.
2. Go around the shape in subprogram P, leaving K on the wall.
3. Clear the middle back and forth. `I` steps along X, as drawn, `J` steps along Y. Then go down by Q and do it all again, until Z.
4. At the full depth, one finish pass around the wall takes the last K.

The shape may have up to 40 moves and no macro variables.

**In KAIJU:** [Pocket milling - Haas](../../mill/haas/pocket.md) `G150`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas | `G150` | `P` shape, `Q` depth step, `I` or `J` sideways step, `K` finish | p. 378-380 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 378-380. [All manuals](../manuals.md)
