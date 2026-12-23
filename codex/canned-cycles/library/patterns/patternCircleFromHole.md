# Holes on a circle, starting at a hole

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool is already over the first hole. You give the way to the center and the angle between the holes.](patternCircleFromHole.svg)

*You give the way to the center and the angle between the holes.*

1. Drill the first hole with an ordinary drilling block.
2. Follow the circle to the next hole and drill it. Repeat until the circle is full.

`C` picks how to move between holes: rapid, straight, or along the circle clockwise or counterclockwise. Words such as `P7.011` skip holes, here 7 to 11.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Fagor 8055 | `G63` | `X Y` to the center, `I` angle step or `K` holes | PDF p. 29 |

Drawn by KAIJU from the description in Fagor 8055 M examples manual, Ref. 0112, PDF p. 29. [All manuals](../manuals.md)
