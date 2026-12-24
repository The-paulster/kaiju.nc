# Tornado tapping

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A special tool chamfers the edge on a narrowing spiral, then goes around on a helix straight to the bottom, making the hole and the thread in one pass.](tornadoTap.svg)

1. Rapid to the R point over the hole.
2. Go to the approach point at the second R point, E above the part.
3. With a chamfer: spiral around and down at pitch 1 (`I`), which cuts a 45° edge.
4. Go around on a helix at pitch 2 (`J`) to the bottom.
5. Clean the bottom if K asks for it, return to the center and rapid out.

The hole position goes in the next line, `G67` ends it.

It needs a Y axis and a macro that the control calls through G130.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G130` | `D` hole diameter, `T` tool diameter, `V` depth, `H` chamfer, `Q0` clockwise, `Q1` counterclockwise. `M1` is the hole axis Z, `M0` is X | p. 21-1 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 21-1. [All manuals](../manuals.md)
