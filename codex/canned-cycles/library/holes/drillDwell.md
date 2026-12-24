# Drill, wait at the bottom

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill feeds to Z, waits there for P, then rapids out.](drillDwell.svg)

*The wait lets the drill clean up the bottom, for a spot face or an accurate depth.*

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Wait for P.
4. Rapid up to R (`G99`) or the start height (`G98`).

**In KAIJU:** [Counterboring / dwell drilling - FANUC](../../mill/fanuc/spotDrilling.md) `G82`, [Spot drilling - Haas](../../lathe/haas/spotDrilling.md) `G82`, [Side spot drilling - Haas](../../lathe/haas/side_spot_cycle_haas.md) `G242`, [Face drilling, out after each peck - Mach4](../../lathe/mach4/face_drill_cycle_mach4.md) `G83`, [Drilling with a wait at the bottom, special format - Mitsubishi](../../lathe/mitsubishi/face_spot_cycle_mitsubishi.md) `G82`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G82`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G82` | P in milliseconds | p. 49 |
| Haas | `G82` | P in seconds | p. 357 |
| Mitsubishi | `G82` | P in milliseconds | p. 365 |
| Mazak | `G82` | P as time or spindle turns | p. 14-66 |
| Siemens | `CYCLE82` | `DTB` is the wait | Job Planning, p. 643 |
| Siemens, ISO mode | `G82` |  | PDF p. 105 |
| Hurco | `G82` |  | PDF p. 441 |
| Syntec | `G82` | P in seconds | PDF p. 118 |
| Centroid | `G82` | P in seconds | PDF p. 22 |
| Centroid | `G182` | For a tilted head | p. 12-31 |
| Mach4 | `G82` | P in seconds | PDF p. 37 |
| Mach4 lathe | `G82` |  | PDF p. 49 |
| LinuxCNC | `G82` | P in seconds | web page |
| Tormach | `G82` |  | web page |
| Anilam | `G82` | `D` is the wait, in seconds | p. 5-3 |
| Acu-Rite | `G82` | `D` is the wait, in seconds | p. 149 |
| Fagor 8055 | `G82` | `K` is the wait | PDF p. 17 |
| NUM | `G82` |  | PDF p. 330 |
| FANUC MANUAL GUIDE i | `G1001` | Type `DWELL` | p. 337 |
| Heidenhain | `201` | Reaming, with the same moves | p. 80 |
| Mitsubishi lathe | `G82` |  | p. 487 |
| Haas lathe | `G82` |  | p. 345 |
| Haas lathe | `G242` | Into the side of the part | p. 385 |

**Close, but a variation of its own:** Mazak `G82` can slow the feed for the last part of the hole.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 49. [All manuals](../manuals.md)
