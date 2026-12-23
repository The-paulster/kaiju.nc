# Grinding, infeed while crossing, stopped by a gauge

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Sloped passes that end when a gauge says the part has reached size.](grindSlopedGauge.svg)

*The slope is drawn much steeper than it really is.*

1. Wait for U.
2. Cross the part while moving in by A.
3. Wait for U.
4. Cross back while moving in by B, and repeat.
5. When the gauge gives its signal, the wheel stops going deeper, runs on to the end, and goes back to the start side at that depth.

`P` is the number of the gauge.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G74` | `P` picks the gauge, `A B` depths, `W` length, `U` wait, `H` repeats | p. 127 |
| Siemens ONE | `CYCLE4074` |  | p. 1195 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 127. [All manuals](../manuals.md)
