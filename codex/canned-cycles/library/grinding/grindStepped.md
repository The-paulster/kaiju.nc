# Grinding, infeed at each end

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel moves in, waits, crosses the part, moves in again, waits, and comes back.](grindStepped.svg)

1. Move the wheel in by the first depth I.
2. Wait for P.
3. Grind across the part.
4. Move in by the second depth J.
5. Wait for P.
6. Grind back. Repeat until the total depth K.

The travel word is the length to grind: the axis letter comes from a parameter on mills.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G79` | Surface grinding along Z: `I J` depths, `K` total, `R` infeed feed, `F` grinding feed, `L` dressing | p. 107 |
| FANUC | `G75` | Plunge grinding along Y, same words | p. 98 |
| FANUC lathe | `G71` | Traverse grinding: `A B` depths, `W` length, `U` wait, `H` repeats | p. 121 |
| Siemens ONE | `CYCLE4071` |  | p. 1187 |
| Siemens ONE | `CYCLE4075` |  | p. 1199 |
| Siemens ONE | `CYCLE4079` |  | p. 1209 |
| Siemens 802D sl grinder | `CYCLE415` | Along a seat; the stop at the ends is given in turns of the part | p. 193 |
| NUM Flexium+ grinder | `G206` | On a shaft, with `EC1`; `G207` inside | p. 73 |
| NUM Flexium+ surface grinder | `G220` | With `EC1`; it can swing sideways too | p. 55 |
| Heidenhain TNC7 | `1041` | With 1051; also on a taper | p. 724 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 107. [All manuals](../manuals.md)
