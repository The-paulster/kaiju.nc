# Thread along a shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The thread follows a written shape instead of a straight line.](threadContour.svg)

1. Rapid in to the depth of the pass.
2. Follow the shape, with the feed locked to the spindle.
3. Rapid out and back. Repeat deeper until the full depth.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `830` | `Q463` depth of a pass, `Q473` full depth, `Q472` pitch | p. 659-663 |
| Heidenhain CNC PILOT | `G31` |  | p. 326 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 659-663. [All manuals](../manuals.md)
