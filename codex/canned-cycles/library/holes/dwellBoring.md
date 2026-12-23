# Bore, wait, feed out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool feeds in, waits at the bottom, then feeds back out.](dwellBoring.svg)

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Wait for P, which cleans up the bottom.
4. Feed back up to R, then rapid to the start height with `G98`.

**In KAIJU:** [Boring, dwell and feed out - FANUC](../../mill/fanuc/dwellBoring.md) `G89`, [Face boring - FANUC](../../lathe/fanuc/faceBoring.md) `G85`, [Side boring - FANUC](../../lathe/fanuc/sideBoring.md) `G89`, [Boring, dwell - Haas](../../lathe/haas/dwellBoring.md) `G89`, [Side boring, dwell - Haas](../../lathe/haas/side_dwell_bore_cycle_haas.md) `G249`, [Boring with a wait, out at the same feed, special format - Mitsubishi](../../lathe/mitsubishi/face_dwell_bore_cycle_mitsubishi.md) `G89`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G89`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G89` |  | p. 69 |
| Haas | `G89` |  | p. 364 |
| Mitsubishi | `G89` |  | p. 393 |
| Mazak | `G89` |  | p. 14-71 |
| Siemens | `CYCLE85` | With `DTB` | Job Planning, p. 644 |
| Siemens | `CYCLE89` |  | Cycles, p. 83 |
| Hurco | `G89` |  | PDF p. 459 |
| Syntec | `G89` |  | PDF p. 146 |
| Centroid | `G89` |  | PDF p. 28 |
| Centroid | `G189` | For a tilted head | p. 12-31 |
| Mach4 | `G89` |  | PDF p. 49 |
| Mach4 lathe | `G89.1` |  | PDF p. 60 |
| LinuxCNC | `G89` |  | web page |
| Tormach | `G89` |  | web page |
| Anilam | `G89` |  | p. 5-8 |
| Acu-Rite | `G89` | `D` is the wait | p. 153 |
| Fagor 8055 | `G89` | `K` is the wait | p. 190-191 |
| Haas lathe | `G89` |  | p. 353 |
| FANUC MANUAL GUIDE i | `G1004` | Set to `DWELL` | p. 345 |
| FANUC MANUAL GUIDE i | `G1104` | On a lathe | p. 487 |

**Close, but a variation of its own:** Siemens ISO `G89` waits, then goes out at rapid like `G86`.

**Not shown as fact:** NUM Flexium `G89` waits for `EF` at the bottom, but its manual says rapid out for milling (p. 234) and feed out in the summary table (p. 241).

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 69. [All manuals](../manuals.md)
