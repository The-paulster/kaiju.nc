# Bore, stop, moved out by hand

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle stops at the bottom and the machine waits for you to move the tool out by hand.](manualBoring.svg)

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Wait for P and stop the spindle. The program stops here.
4. Move the tool off the wall and out by hand, then press cycle start.
5. The control rapids to R (`G99`) or the start height (`G98`) and starts the spindle.

**In KAIJU:** [Boring, manual return - FANUC](../../mill/fanuc/manualBoring.md) `G88`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G88` |  | p. 67 |
| Mitsubishi | `G88` |  | p. 392 |
| Hurco | `G88` | ISNC mode | PDF p. 457 |
| Syntec | `G88` |  | PDF p. 143 |
| Mach4 | `G88` |  | PDF p. 48 |
| Mach4 lathe | `G88.1` |  | PDF p. 59 |
| Tormach | `G88` |  | web page |
| Haas lathe | `G247`, `G248` | On the side of the part | p. 391 |

**Close, but a variation of its own:** LinuxCNC accepts `G88` but doesn't run it.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 67. [All manuals](../manuals.md)
