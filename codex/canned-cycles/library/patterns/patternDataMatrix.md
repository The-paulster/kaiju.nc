# Data matrix code

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Text is turned into a square code of small drilled dots.](patternDataMatrix.svg)

*The dots drawn here are only an example, not a real code.*

1. Rapid to the lower left corner, then up to the first dot.
2. Drill it with the cycle you defined before, then go along the row.
3. Go back to the left for the next row down. The last dot is at the bottom right.

You give the text and either the whole size or the spacing of the dots. The control works out the pattern.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `224` | `Q458` chooses dot spacing or whole size, `Q459` is that size | p. 257 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 257. [All manuals](../manuals.md)
