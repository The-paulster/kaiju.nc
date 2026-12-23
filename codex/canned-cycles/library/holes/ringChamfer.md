# Chamfer a hole by circling

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![At the chamfer depth the cutter arcs out from the center, goes once around plus a short overlap, and arcs back.](ringChamfer.svg)

*For a round chamfer cutter that's smaller than the hole.*

1. Rapid over the hole, then down to D below R.
2. Feed to Z.
3. Arc out from the center to the radius Q.
4. Go once around, then on for the overlap P.
5. Arc back to the center, then rapid up to R (`G99`) or the start height (`G98`).

`G71.1` goes clockwise, as drawn. `G72.1` goes counterclockwise.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G71.1`, `G72.1` | `Q` radius, `P` overlap as an arc length, `D` start distance | p. 14-57 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-57. [All manuals](../manuals.md)
