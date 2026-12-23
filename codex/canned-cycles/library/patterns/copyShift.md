# Copy a shape by shifting it

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A subprogram is repeated, moved over by the same distance each time.](copyShift.svg)

1. Run the subprogram P once.
2. Shift by I in X and J in Y, then run it again, until there are L copies.

## Known to use this style

| Control | Code | Note | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G72.2` |  | p. 174 |
| Siemens, ISO mode | `G72.2` | Shifts before the first copy too | PDF p. 164 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 174. [All manuals](../manuals.md)
