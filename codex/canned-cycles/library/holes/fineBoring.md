# Fine boring

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle stops at a fixed angle, the tool shifts off the wall by Q, rapids out, and shifts back.](fineBoring.svg)

*The shift is drawn larger than it really is.*

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Wait for P and stop the spindle at its fixed angle.
4. Shift by Q, away from the cutting tip.
5. Rapid out to R (`G99`) or the start height (`G98`).
6. Shift back and start the spindle.

**In KAIJU:** [Fine boring - FANUC](../../mill/fanuc/fineBoring.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G86`

## Known to use this style

| Control | Code | Shift | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G76` | `Q`; direction from parameter 5148 | p. 46 |
| Haas | `G76` | `Q`, or `I` and `J` | p. 352 |
| Mitsubishi | `G76` | `I J`, or `Q` by parameter | p. 400 |
| Mazak | `G76` | `Q`; direction from parameter I14 | p. 14-62 |
| Siemens | `CYCLE86` | `RPA`, `RPO` and `RPAP` | Job Planning, p. 648 |
| Siemens, ISO mode | `G76` | `Q` | PDF p. 99 |
| Hurco | `G76` | ISNC mode; `G86` in BNC mode | PDF p. 437 |
| Syntec | `G76` | `Q`; direction from a parameter | PDF p. 110 |
| Centroid | `G76` | `Q`; direction from parameter 136 | PDF p. 21 |
| Centroid | `G176` | For a tilted head | p. 12-31 |
| Mach4 | `G76` | `I` and `J` | PDF p. 43 |
| Mach4 lathe | `G76.1` |  | PDF p. 54 |
| Anilam | `G86` | `I`, with `C` for the angle | p. 5-6 |
| Acu-Rite | `G86` | `I` in X, with `C` for the angle | p. 151 |
| Fagor 8055 | `G86` | `D` in X and `E` in Y, with `Q` for the angle | p. 175-177 |
| NUM | `G86` | `EA` for the angle | PDF p. 331 |
| NUM Flexium | `G86` | `EP`, or 2 mm without it; `EC` for the angle | p. 225-226 |
| FANUC MANUAL GUIDE i | `G1005` | `Q` | p. 347 |

**Close, but a variation of its own:** Heidenhain cycle 202 goes out at a feed rate, and Mazak `G75` changes how it cuts the last part.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 46. [All manuals](../manuals.md)
