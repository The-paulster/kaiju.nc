# Rectangular boss

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter arcs onto the block, goes around it, and steps in until it reaches size.](bossRectangular.svg)

1. Move from the center of the boss to the start point beside it, and down to the first depth.
2. Arc onto the boss.
3. Go around once.
4. Step in and go around again until the finished size is reached.

Then it leaves on an arc, goes down and repeats until the full depth. Last it finishes.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `256` | `Q218 Q219` finished size, `Q424 Q425` raw size | p. 196 |
| Siemens | `CYCLE76` |  | Job Planning, p. 667 |
| Beckhoff | `SysMillRectangularSpigot` |  | PDF p. 76 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 196. [All manuals](../manuals.md)
