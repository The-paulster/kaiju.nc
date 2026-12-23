# Dress the rim and one side together

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A diamond runs along the rim, around the corner and up the side in one path, and goes back clear of it.](dressRimSide.svg)

1. Move in by the dressing amount Q1013.
2. Run along the rim, around the corner and up the side.
3. Lift off, go back clear of the wheel, and repeat Q1019 times. Then make Q1020 runs without moving in.

`Q1016` picks the direction: toward the wheel's edge or away from it.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain TNC7 | `1012` | `Q1023` splits the amount between rim and side | p. 656 |
| Siemens 802D sl grinder | `CYCLE416` | `X_AB` amount, `N_ABR` strokes; a corner radius, chamfer or relief is dressed on the way | p. 199 |
| NUM Flexium+ grinder | `G240` | `ED3` or `ED5` rim and one side, `ED7` rim and both sides | p. 47 |
| NUM Flexium+ grinder | `G245` | `EF` shapes a new wheel on the same faces | p. 46 |

Drawn by KAIJU from the description in Heidenhain TNC7 machining cycles manual, 09/2024, p. 656. [All manuals](../manuals.md)
