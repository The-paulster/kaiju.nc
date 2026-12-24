# Mill a hole in a helix

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The end mill spirals down to depth, makes one flat circle at the bottom, returns to the center and lifts out.](helicalBore.svg)

1. Rapid over the center, to the clearance height Q200.
2. Move out to the wall on a half circle.
3. Go down in a helix, dropping Q334 each turn.
4. At the depth, make one more flat circle to clean the bottom.
5. Return to the center and lift out. Repeat with bigger circles until the hole is Q335 wide.

With `Q342` you can say how big the hole already is.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `208` | `Q335` diameter, `Q334` depth per turn | p. 102 |
| Fagor 8055 | `G210` | `J` diameter, `B` depth per turn. A negative `B` skips the flat circle | p. 192 |
| Beckhoff | `SysDrillHelicalMilling` | Can also mill a flat recess at the end | PDF p. 29 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 102. [All manuals](../manuals.md)
