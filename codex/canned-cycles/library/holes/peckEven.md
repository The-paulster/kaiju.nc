# Peck drilling, all pecks equal

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The peck is rounded down so every peck, including the last, is the same size.](peckEven.svg)

*Here `I` is 10 mm and the drill travels 27 mm from R to Z. That needs three pecks, so each one is 9 mm. A plain `G83` would end with a short 7 mm peck.*

1. Rapid down to R.
2. Feed down by one peck. `I` is the largest it may be; the control divides the hole evenly.
3. Rapid back up to R.
4. Rapid down to 0.5 mm (0.02 in) above the last depth.
5. Feed down one more peck. Repeat until Z.
6. Rapid out.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Anilam | `G83` | `I` is the largest peck | p. 5-4 |
| Acu-Rite | `G83` | `I` is the largest peck | p. 149 |

Drawn by KAIJU from the description in Anilam 6000i manual, 627785-21, p. 5-4. [All manuals](../manuals.md)
