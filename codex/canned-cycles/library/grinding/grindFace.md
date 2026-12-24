# Surface grinding with a sideways step

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel strokes along the part and steps sideways at each end, so it covers a face wider than itself.](grindFace.svg)

*The stock is drawn much thicker than it is.*

1. Rapid to the first corner, just above the stock.
2. Move down by EI.
3. Stroke along X at the feed F.
4. Step sideways by EE and stroke back. Repeat until the whole width is covered.
5. Move down again and cover the face again, until Y. The last EN coverings take nothing off.

`EC0` drifts sideways all the time instead of stepping at the ends.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM Flexium+ surface grinder | `G222` | `X EX` ends of the stroke, `Z EZ` width, `EE` sideways step, `EF` sideways feed, `EI` depth, `EN` coverings at the end | p. 58 |

Drawn by KAIJU from the description in NUM Flexium+ Surface Grinding manual, M00050EN-00, p. 58. [All manuals](../manuals.md)
