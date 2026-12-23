# Copy a shape by turning it

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A subprogram is repeated, turned by the same angle each time around one center.](copyRotate.svg)

*The first call sets the subprogram P, the center X Y, the angle R and the number of copies L.*

1. Run the subprogram once.
2. Turn the coordinates by R and run it again, until there are L copies.

## Known to use this style

| Control | Code | Note | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G72.1` |  | p. 174 |
| Siemens, ISO mode | `G72.1` | Turns before the first copy too | PDF p. 164 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 174. [All manuals](../manuals.md)
