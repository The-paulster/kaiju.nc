# Engrave text in a line

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Each stroke of each letter is cut in one go, with a lift between strokes.](engraveLine.svg)

1. Rapid over the start of the first stroke.
2. Feed down at the depth feed rate.
3. Follow the stroke.
4. Lift and rapid to the next stroke. Repeat until the text is done.

Haas, Heidenhain and Beckhoff can also cut a serial number that goes up by one each time.

**In KAIJU:** [Text engraving - Haas](../../mill/haas/engraving.md) `G47`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas | `G47` | `J` letter height, `I` angle, `P1` serial number, text in brackets | p. 332 |
| Heidenhain | `225` | `QS500` text, `Q513` height, `Q516` 0 for a line | p. 445 |
| Siemens | `CYCLE60` |  | Job Planning, p. 683 |
| Anilam | `G190` | `E` letter height, `C` angle | p. 5-46 |
| Beckhoff | `SysMillEngrave` |  | PDF p. 154 |
| Acu-Rite | `G190` | `A` text, `E` letter height, `C` angle | p. 193-194 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 332. [All manuals](../manuals.md)
