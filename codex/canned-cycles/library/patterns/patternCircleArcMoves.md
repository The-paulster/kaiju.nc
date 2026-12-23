# Holes on a circle, moving along the arc

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool follows the circle between holes instead of cutting across.](patternCircleArcMoves.svg)

*Useful when something stands up in the middle, like the boss here.*

1. Rapid to the first hole.
2. Drill it, then follow the circle to the next one. Repeat for every hole.

`R1` turns the arc moves on.

## Known to use this style

| Control | Code | What turns it on | Where it's described |
| --- | --- | --- | --- |
| Anilam | `G79` | `R1` | p. 5-10 |
| Acu-Rite | `G79` | `R1` | p. 154 |
| Heidenhain | `220` | `Q365` at 1 | p. 250 |
| Fagor 8055 | `G63` | `C` | PDF p. 29 |
| Siemens | `HOLES2` | Tens digit of `_VARI` at 1 | Job Planning, p. 660 |

**Close, but a variation of its own:** without it, these controls go straight from hole to hole.

Drawn by KAIJU from the description in Anilam 6000i manual, 627785-21, p. 5-10. [All manuals](../manuals.md)
