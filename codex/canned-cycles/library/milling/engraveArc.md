# Engrave text on an arc

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The letters follow part of a circle.](engraveArc.svg)

1. Rapid over the start of the first stroke.
2. Feed down at the depth feed rate.
3. Follow the stroke.
4. Lift and rapid to the next stroke, turning with the arc.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `225` | `Q516` at 1 or 2, `Q517` radius | p. 445 |
| Siemens | `CYCLE60` | Text on an arc | Job Planning, p. 683 |
| Beckhoff | `SysMillEngrave` |  | PDF p. 154 |
| Acu-Rite | `G191` | `A` text, `E` letter height, `R` radius | p. 195-196 |

**Close, but a variation of its own:** Haas `G47` can't engrave along an arc.

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 445. [All manuals](../manuals.md)
