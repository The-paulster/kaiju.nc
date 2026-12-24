# Mill a hole in one circle

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The end mill moves out at an angle to half the radius, arcs onto the wall, goes once around and comes back the same way.](holeMillAngled.svg)

1. From the center, move out to half the radius, at 45°.
2. Arc onto the wall.
3. Go once around, counterclockwise.
4. Arc off to half the radius, at 135°.
5. Return to the center. With finish stock `S`, the whole path repeats at the final size and the feed `K`.

A negative `D` goes clockwise. It mills through holes or counterbores.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Anilam | `G76` | `D` diameter, `H` start height, `J` rough feed, `K` finish feed, `S` finish stock | p. 5-18 |

Drawn by KAIJU from the description in Anilam 6000i manual, 627785-21, p. 5-18. [All manuals](../manuals.md)
