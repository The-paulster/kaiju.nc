# Mill along an outline

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter arcs onto the shape, follows it at each depth, and arcs off.](contourPath.svg)

1. Rapid beside the shape and down to the first depth.
2. Come onto the shape along an arc, a line or straight at it.
3. Follow the shape to its end.
4. Leave the same way, then repeat deeper until the full depth. On an open shape the cutter can also cut on the way back.

Finishing allowances stay on the side and the floor until the last pass.

Drawn for climb milling.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE72` | Named contour; milling on it, left or right of it | Job Planning, p. 685 |
| Siemens | `CYCLE72` |  | Cycles, p. 163 |
| Heidenhain | `25` | Contour train; `Q15` climb, conventional or both ways | p. 292 |
| Heidenhain | `270` | How to arrive and leave | p. 290 |
| Anilam | `G175` | Contour cycles, and `G171 G172` for sides | p. 5-38 |
| Acu-Rite | `G171`, `G172` | Round and rectangular shapes, inside or outside | p. 165-168 |
| Hurco | Mill Ellipse | An ellipse | PDF p. 215 |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, p. 685. [All manuals](../manuals.md)
