# Mill along an outline in 3D

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The outline can rise and fall, and the cutter follows it in all three axes.](contourPath3D.svg)

1. Rapid to the start and go to the first depth.
2. Follow the outline, up and down as it's written.
3. Go down one step at the end, if there is more to cut.
4. Come back along the outline, or return to the start and cut the same way again.

Drawn with `Q15=0`, cutting both ways.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `276` | `Q15` climb, conventional or both ways | p. 302 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 302. [All manuals](../manuals.md)
