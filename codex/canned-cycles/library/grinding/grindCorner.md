# Diameter, corner radius and shoulder in one path

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel grinds along the diameter, around the corner and up the shoulder without stopping.](grindCorner.svg)

*The stock is drawn much thicker than it is.*

1. Grind along the diameter.
2. Go around the corner radius R.
3. Go up the shoulder and past it by EL.
4. Move clear, go back to the start and move in by EI. Repeat until size.

The last EN passes take nothing off. The control works out the shape from the corner and the radius, so no shape is written.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM Flexium+ grinder | `G216` | `X Z` the corner, `EX EZ` start, `R` radius, `EL` run past the ends, `EI` depth of each pass, `EN` passes at the end | p. 89 |
| NUM Flexium+ grinder | `G217` | The same inside a bore | p. 119 |
| Siemens 802D sl grinder | `CYCLE414` | Only the radius, inside or outside, in one pass | p. 190 |

Drawn by KAIJU from the description in NUM Flexium+ Cylindrical Grinding manual, M00049EN-01, p. 89. [All manuals](../manuals.md)
