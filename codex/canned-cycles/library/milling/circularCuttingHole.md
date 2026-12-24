# Circular cutting as a hole cycle

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Like a drilling cycle, but at Z the cutter goes around the hole once and returns to the center.](circularCuttingHole.svg)

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Arc out to the wall on a half circle.
4. Go around once.
5. Arc back to the center.
6. Rapid up to R (`G99`) or the start height (`G98`).

`P` is the compensation number, `L` the number of repeats.

A positive Q goes clockwise and a negative Q counterclockwise. It repeats like a drilling cycle, so one line can do many holes.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G75` | `Q` radius, `P` compensation number, `L` repeats | p. 398 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 398. [All manuals](../manuals.md)
