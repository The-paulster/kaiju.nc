# Drill

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill rapids to R, feeds to Z in one go, then rapids out.](drill.svg)

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Rapid up to R. `G99` stops here.
4. Rapid up to the start height with `G98`.

**In KAIJU:** [Drilling - FANUC](../../mill/fanuc/drilling.md) `G81`, [Drilling - Haas](../../lathe/haas/drilling.md) `G81`, [Side drilling - Haas](../../lathe/haas/side_drill_cycle_haas.md) `G241`, [Drilling, special format - Mitsubishi](../../lathe/mitsubishi/face_plain_drill_cycle_mitsubishi.md) `G81`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G81`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G81` |  | p. 48 |
| Haas | `G81` |  | p. 356 |
| Mitsubishi | `G81` |  | p. 364 |
| Mazak | `G81` |  | p. 14-65 |
| Siemens | `CYCLE81` |  | Job Planning, p. 642 |
| Siemens, ISO mode | `G81` |  | PDF p. 103 |
| Hurco | `G81` |  | PDF p. 439 |
| Syntec | `G81` |  | PDF p. 115 |
| Centroid | `G81` |  | PDF p. 21 |
| Centroid | `G181` | For a tilted head | p. 12-31 |
| Mach4 | `G81` |  | PDF p. 35 |
| Mach4 lathe | `G81` |  | PDF p. 47 |
| LinuxCNC | `G81` |  | web page |
| Tormach | `G81` |  | web page |
| grblHAL | `G81` |  | web page |
| MASSO | `G81` |  | web page |
| Roland | `G81` |  | PDF p. 46 |
| NUM | `G81` |  | PDF p. 330 |
| Fagor 8055 | `G81` | Depth is `I`, retract plane is `Z` | PDF p. 16 |
| Anilam | `G81` | `P` is the return height, not a dwell | p. 5-2 |
| Acu-Rite | `G81` | `P` is the return height, not a dwell | p. 148 |
| FANUC MANUAL GUIDE i | `G1000` |  | p. 335 |
| FANUC MANUAL GUIDE i | `G1001` | Type `NORMAL` | p. 337 |
| Beckhoff | `SysDrillCenterHole` |  | PDF p. 19 |
| Okuma lathe | `G181` |  | code list only |
| Okuma | `G81` |  | code list only |
| Mitsubishi lathe | `G81` |  | p. 486 |
| Haas lathe | `G81` |  | p. 345 |
| Beckhoff | `SysDrillBoring` | Opens up a hole that is already drilled | PDF p. 15 |
| FANUC MANUAL GUIDE i | `G1100` | On a lathe | p. 483 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 48. [All manuals](../manuals.md)
