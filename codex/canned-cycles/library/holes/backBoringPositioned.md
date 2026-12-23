# Back boring at positioning feeds

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The bar goes through the hole at a positioning feed, cuts upward, moves out of the counterbore and leaves.](backBoringPositioned.svg)

1. Rapid to the clearance height, stop at a fixed angle and move off center by Q251.
2. Go down through the hole at the positioning feed Q253 until the edge is below the part.
3. Move back to the center and start the spindle and coolant.
4. Feed up to the counterbore depth Q249 at Q254, and wait for Q255 if it's set.
5. Move back down out of the counterbore.
6. Stop at the fixed angle and move off center.
7. Rapid back up through the hole, recenter, and restore the spindle.

Instead of R and Z you give the part thickness Q250, the counterbore depth Q249, and the edge height Q252.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `204` | `Q251` off-center distance, `Q214` direction | p. 91 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 91. [All manuals](../manuals.md)
