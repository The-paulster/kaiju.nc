# Adaptive clearing

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Overlapping loops keep the same thin slice in front of the cutter, so it can cut at full depth and high feed.](pocketAdaptive.svg)

*This is a sketch of the idea. The control works out the real path.*

1. Go down on a helix, or outside an open edge.
2. Cut in loops that never take more than the set width. The way back is clear of the wall and at high feed.

Then it repeats at the next depth, or cleans up steps on the way back up. The floor and the walls are finished by cycles of their own.

Cycle 271 gives the shape, 272 roughs, 273 finishes the floor, 274 finishes the walls and 277 breaks the edges. Ready-made shapes are cycles 1271 to 1282.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `272` | `Q370` overlap, `Q575` order of depths | p. 325 |
| Heidenhain TNC7 | `1274` | A round slot as a ready-made shape for 272 to 274 and 277 | p. 157 |
| Hurco | ADP Zigzag, ADP 1-Way | Zigzag cuts both ways, 1-Way skims back over the part | PDF p. 322-323 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 325. [All manuals](../manuals.md)
