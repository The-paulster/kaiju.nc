# Circular boss

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes around a round boss on a spiral, then once around at size.](bossCircular.svg)

1. Move from the center of the boss to the start point beside it, and down to the first depth.
2. Arc onto the boss.
3. Go around on a spiral, moving in all the time.
4. Go once around at the finished size.

Then it leaves on an arc, goes down and repeats until the full depth. Last it finishes.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `257` | `Q223` finished diameter, `Q222` raw diameter | p. 202 |
| Siemens | `CYCLE77` |  | Job Planning, p. 669 |
| Beckhoff | `SysMillCircularSpigot` |  | PDF p. 71 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 202. [All manuals](../manuals.md)
