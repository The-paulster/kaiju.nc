# Shape wrapped around a cylinder

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The shape is written flat, and the control turns the part so it wraps around a cylinder.](cylinderContour.svg)

1. Rapid over the first point.
2. Follow the shape. X becomes a turn of the part, Y runs along it.

It ends at the start and repeats deeper until the full depth.

Lengths can be in millimeters or degrees (`Q17`). The part must be centered on the rotary table.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `27`, `39` | `Q16` cylinder radius; 39 follows the outline on one side | p. 383 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 383. [All manuals](../manuals.md)
