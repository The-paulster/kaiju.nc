# Box turning, taper

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same box with a sloped cut.](boxTurningTaper.svg)

1. Rapid in to X plus the taper R.
2. Feed along the slope to X Z.
3. Feed back out to the start X.
4. Rapid back to the start Z.

R is the difference in radius from the end of the cut to its start. Negative makes the start smaller, as drawn. Haas and Mazak use `I`.

**In KAIJU:** [OD/ID turning, single pass - FANUC system A](../../lathe/fanuc/turning.md) `G90`, [OD/ID turning, one pass - Centroid](../../lathe/centroid/turn_cycle_centroid.md) `G90`, [OD/ID turning, single pass - Haas](../../lathe/haas/turn_cycle_haas.md) `G90`, [Turning, one box - Mazak](../../lathe/mazak/turn_cycle_mazak.md) `G90`, [Turning, one box - Mitsubishi](../../lathe/mitsubishi/turn_cycle_mitsubishi.md) `G90`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G90` | System A; `G77` in system B | p. 35 |
| Haas lathe | `G90` |  | p. 354 |
| Mazak | `G90` |  | p. 14-2 |
| Mitsubishi lathe | `G77` | Or `G90`, by code list | p. 373 |
| Syntec lathe | `G20` | System C number | PDF p. 26 |
| Centroid lathe | `G90` |  | PDF p. 22 |
| Mitsubishi | `G174` | Mill with a turning table | p. 436 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 35. [All manuals](../manuals.md)
