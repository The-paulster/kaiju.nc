# Grinding, infeed while crossing

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel goes deeper all the way across, so each pass is slightly sloped, and it waits at both ends.](grindSloped.svg)

*The slope is drawn much steeper than it really is.*

1. Wait for P.
2. Cross the part while moving in by I.
3. Wait for P.
4. Cross back while moving in by J, or by I again. Repeat until the total depth K.

The travel word is the length to grind: the axis letter comes from a parameter on mills.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G78` | Continuous-feed surface grinding | p. 104 |
| FANUC lathe | `G73` | Oscillation grinding: `A B` depths, `W` length, `U` wait, `H` repeats | p. 125 |
| Siemens ONE | `CYCLE4073` |  | p. 1193 |
| Siemens ONE | `CYCLE4078` |  | p. 1207 |
| NUM Flexium+ grinder | `G206` | On a shaft, with `EC0`; `G207` inside | p. 73 |
| NUM Flexium+ surface grinder | `G220` | With `EC0` | p. 55 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 104. [All manuals](../manuals.md)
