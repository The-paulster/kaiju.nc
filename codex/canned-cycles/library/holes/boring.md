# Bore or ream, feed out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool feeds in and feeds back out with the spindle turning, so it leaves no line in the bore.](boring.svg)

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Feed back up to R, spindle still turning.
4. Rapid up to the start height with `G98`.

**In KAIJU:** [Boring, feed out - FANUC](../../mill/fanuc/feedBoring.md) `G85`, [Face boring, out at the feed - Centroid](../../lathe/centroid/face_bore_cycle_centroid.md) `G85`, [Face boring - Haas](../../lathe/haas/face_bore_cycle_haas.md) `G85`, [Side boring - Haas](../../lathe/haas/side_bore_cycle_haas.md) `G245`, [Boring, out at the same feed, special format - Mitsubishi](../../lathe/mitsubishi/face_feed_bore_cycle_mitsubishi.md) `G85`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G85` |  | p. 62 |
| Haas | `G85` |  | p. 363 |
| Mitsubishi | `G85` |  | p. 386 |
| Siemens, ISO mode | `G85` |  | PDF p. 109 |
| Hurco | `G85` |  | PDF p. 449 |
| Syntec | `G85` |  | PDF p. 132 |
| Centroid | `G85` |  | PDF p. 27 |
| Centroid | `G185` | For a tilted head | p. 12-31 |
| Mach4 | `G85` |  | PDF p. 44 |
| LinuxCNC | `G85` |  | web page |
| Tormach | `G85` |  | web page |
| Anilam | `G85` |  | p. 5-6 |
| Acu-Rite | `G85` |  | p. 151 |
| Fagor 8055 | `G85` | Waits first if `K` is given | p. 173-174 |
| NUM | `G85` |  | PDF p. 331 |
| FANUC MANUAL GUIDE i | `G1003` |  | p. 343 |
| Heidenhain | `201` | Reaming; `Q208` at 0 gives the same feed out | p. 80 |
| Beckhoff | `SysDrillReaming` |  | PDF p. 32 |
| Haas lathe | `G85` |  | p. 352 |
| Centroid lathe | `G85` |  | PDF p. 22 |
| Mach4 lathe | `G85` |  | PDF p. 45 |
| Haas lathe | `G245` | Into the side of the part | p. 388 |
| FANUC MANUAL GUIDE i | `G1004` | Set to `CUT` | p. 345 |
| FANUC MANUAL GUIDE i | `G1103` | On a lathe | p. 486 |

**Close, but a variation of its own:** Siemens `CYCLE85`, Mazak `G85` and FANUC lathes feed out at a different rate.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 62. [All manuals](../manuals.md)
