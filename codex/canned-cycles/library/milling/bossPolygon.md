# Polygon boss

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes around a boss with any number of flat sides.](bossPolygon.svg)

1. Move from the center of the boss to the start point beside it, and down to the first depth.
2. Arc onto the boss.
3. Go around on a spiral, moving in.
4. Go once around the finished shape.

Then it leaves on an arc, goes down and repeats until the full depth. Last it finishes.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `258` | `Q571` diameter, `Q573` circle inside (0) or outside (1) the shape, `Q572` sides | p. 207-209 |
| Siemens | `CYCLE79` |  | Job Planning, p. 671 |
| Beckhoff | `SysMillMultiEdge` |  | PDF p. 82 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 207-209. [All manuals](../manuals.md)
