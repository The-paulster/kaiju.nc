# Threading in passes, taper

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same cycle on a cone, such as a pipe thread.](threadingTaperPasses.svg)

1. Rapid to the depth of the first cut.
2. Cut along the slope, and pull out near the end if a chamfer is set.
3. Rapid out.
4. Rapid back, go deeper and repeat.

**In KAIJU:** [Threading, two-block - FANUC](../../lathe/fanuc/threadingTwoBlock.md) `G76`, [Threading in passes - Centroid](../../lathe/centroid/thread_passes_cycle_centroid.md) `G76`, [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`, [Threading in passes - Mazak](../../lathe/mazak/thread_passes_cycle_mazak.md) `G76`, [Threading in passes, two lines - Mitsubishi](../../lathe/mitsubishi/thread_passes_cycle_mitsubishi.md) `G76`, [Threading in passes, special one-line format - Mitsubishi](../../lathe/mitsubishi/thread_passes_one_line_cycle_mitsubishi.md) `G76`, [Threading in passes, one or more starts - Syntec](../../lathe/syntec/thread_passes_cycle_syntec.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | Taper word | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` | `R` in the second line | p. 82 |
| Haas lathe | `G76` | `I` | p. 341 |
| Mazak | `G76` |  | p. 14-27 |
| Mitsubishi lathe | `G76` | `R` in the second line | p. 416 |
| Syntec lathe | `G78` | `R` | PDF p. 101 |
| Centroid lathe | `G76` |  | PDF p. 20 |
| Siemens | `CYCLE99` | Two diameters or an angle | Job Planning, p. 699 |
| Siemens | `CYCLE97` | `DM1` and `DM2` | Cycles, p. 327 |
| Heidenhain | `832` |  | p. 654 |
| Heidenhain CNC PILOT | `G31` |  | p. 326 |
| Fagor 8055 lathe | `G86` | Two diameters, `X` and `Q` | p. 187-192 |
| NUM Flexium | `G33` | `EA` angle | p. 245-250 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 82. [All manuals](../manuals.md)
