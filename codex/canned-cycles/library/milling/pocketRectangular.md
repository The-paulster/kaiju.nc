# Rectangular pocket, inside out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes down in the middle and works outward in larger and larger rectangles.](pocketRectangular.svg)

1. Rapid over the center and go down to the first depth.
2. Work outward to the finishing allowance.
3. Move off the wall, lift, and return to the center.
4. Go down again and repeat until the full depth.

Last it finishes the walls, then the floor.

See [ways into the metal](pocketEntry.md) for step 1.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `251` | `Q218 Q219` sides, `Q220` corner radius, `Q224` angle | p. 169 |
| Siemens | `POCKET3` | Length, width, corner radius, angle | Job Planning, p. 662 |
| Anilam | `G78` | `M W` sides, `U` corner radius; ramps in from the lower left corner | p. 5-23 |
| Fagor 8055 | `G87` |  | PDF p. 20 |
| NUM | `G45` | `EX EY` sides, `EB` corner radius | PDF p. 326 |
| Beckhoff | `SysMillRectangularPocket` |  | PDF p. 93 |
| Acu-Rite | `G78` | `M W` sides, `U` corner radius; the manual gives the words, not the order of moves | p. 172-173 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 169. [All manuals](../manuals.md)
