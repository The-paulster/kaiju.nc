# Bore, stop, rapid out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle stops at the bottom and the tool rapids out.](stopBoring.svg)

*Quick, but the still tool can leave a straight line in the bore.*

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Stop the spindle.
4. Rapid out to R (`G99`) or the start height (`G98`), then start the spindle.

**In KAIJU:** [Boring, spindle stop - FANUC](../../mill/fanuc/stopBoring.md) `G86`, [Boring, spindle stop - Haas](../../lathe/haas/stopBoring.md) `G86`, [Side boring, spindle stop - Haas](../../lathe/haas/side_stop_bore_cycle_haas.md) `G246`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G86` |  | p. 63 |
| Haas | `G86` |  | p. 363 |
| Mitsubishi | `G86` | Waits for `P` first | p. 387 |
| Mazak | `G86` |  | p. 14-69 |
| Siemens, ISO mode | `G86` |  | PDF p. 111 |
| Siemens, ISO mode | `G89` | Waits for `P` first | PDF p. 116 |
| Hurco | `G86` | ISNC mode | PDF p. 451 |
| Syntec | `G86` |  | PDF p. 135 |
| Mach4 | `G86` |  | PDF p. 45 |
| Mach4 lathe | `G86` |  | PDF p. 56 |
| LinuxCNC | `G86` | Waits for `P` first | web page |
| Tormach | `G86` |  | web page |
| Roland | `G86` |  | PDF p. 50 |
| Haas lathe | `G86` |  | p. 353 |
| Haas lathe | `G246` | Into the side of the part | p. 390 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 63. [All manuals](../manuals.md)
