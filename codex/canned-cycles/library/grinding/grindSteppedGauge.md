# Grinding, infeed at each end, stopped by a gauge

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same moves, but a gauge measures the part and ends the cycle the moment it reaches size.](grindSteppedGauge.svg)

1. Move the wheel in by I.
2. Wait for P.
3. Grind across.
4. Move in by J.
5. Wait for P.
6. Grind back, and repeat.
7. When the gauge gives its signal, the wheel finishes the crossing it is in and goes back to the start side at that depth. It doesn't lift by itself. During an infeed or a wait it stops there at once.

Without a signal it ends at the total depth K or after the set number of repeats.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G77` | Plunge grinding to size | p. 101 |
| FANUC lathe | `G72` | Traverse grinding to size; `P` picks the gauge | p. 123 |
| Siemens ONE | `CYCLE4072` |  | p. 1189 |
| Siemens ONE | `CYCLE4077` |  | p. 1202 |
| Siemens 802D sl grinder | `CYCLE415` | With a gauge on the part | p. 193 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 101. [All manuals](../manuals.md)
