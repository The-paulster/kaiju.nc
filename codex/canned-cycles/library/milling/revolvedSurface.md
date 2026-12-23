# Surface made by turning a line

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![You write one line. The control turns it around an axis in small steps and cuts along it each time.](revolvedSurface.svg)

1. Rapid to the start point.
2. Feed down to the first point of the line.
3. Follow the line at the cutting feed.
4. Rapid up.
5. Rapid back to the start point. Turn the line by A around the axis and repeat until the angle J.

The axis can point any way. `R` stops the tool from going below a height.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM, NUMAFORM | `H6060.7` | `M N` first and last block of the line, `I J` first and last angle, `A` step | p. 2-10 |
| NUM, NUMAFORM | `H7070.8` | A surface between several written sections instead | p. 4-1 |
| Hurco | `3D Mold` | Turns a line around X or Z, or moves it along Y, one way or both ways | PDF p. 216 |
| Hurco | Swept Surface | Moves a line along any other line | PDF p. 256 |

Drawn by KAIJU from the description in NUMAFORM programming manual, 938678/A, p. 2-10. [All manuals](../manuals.md)
