# Plunge grinding

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel goes straight in, slower at each stage, and stays at size until it stops cutting.](grindPlunge.svg)

*The stock is drawn much thicker than it is.*

1. Rapid to Z, then toward the part. Rapid stops EP short.
2. Feed straight in until the first X is left.
3. Feed on, slower, until the next X is left. There can be more stages.
4. Feed the last bit slowest, to size.
5. Stay at size for ET without moving in, until the wheel stops cutting (spark-out).
6. Back off by EK, then rapid out.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM Flexium+ grinder | `G200` | One line for each stage: `X` stock left, `F` feed, `ET` spark-out, `EK` back-off | p. 64 |
| NUM Flexium+ grinder | `G201` | The same inside a bore | p. 94 |
| Siemens 802D sl grinder | `CYCLE410` | `A_SR A_SL A_FS` stock for each stage, `F_SR F_SL F_FSL` feeds, `TIME` spark-out | p. 171 |
| MachMotion centerless grinder | `G241` | Centerless: a position and a feed for rapid, coarse, medium and fine, `J` spark-out. `G246` backs out | web page |

Drawn by KAIJU from the description in NUM Flexium+ Cylindrical Grinding manual, M00049EN-01, p. 64. [All manuals](../manuals.md)
