# Taper grinding, back and forth

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel follows the taper from end to end and moves in a little at each end.](grindTaper.svg)

*The stock is drawn much thicker than it is.*

1. Move in by EI.
2. Cross along the slope at the feed F, then wait EF.
3. Move in by EJ.
4. Cross back along the slope, then wait EE. Repeat until size, then make EN passes without moving in.

`EC0` moves in while crossing instead of at the ends. The wheel can run past the ends.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM Flexium+ grinder | `G210` | `X EX` diameters at the ends, or `EU` the angle; `EI EJ` infeed, `EE EF` waits, `EA P` run past the ends, `EN` passes at the end | p. 79 |
| NUM Flexium+ grinder | `G211` | The same inside a bore | p. 109 |
| Siemens 802D sl grinder | `CYCLE405` | Back and forth, or plunge by plunge | p. 165 |

Drawn by KAIJU from the description in NUM Flexium+ Cylindrical Grinding manual, M00049EN-01, p. 79. [All manuals](../manuals.md)
