# Thread with several starts

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same thread is cut again from another angle of the spindle, so two or more grooves run side by side.](threadMultiStart.svg)

1. Rapid in.
2. Cut the first groove. The lead is the pitch times the number of starts.
3. Rapid out and back.
4. Wait for the spindle to reach the next start angle and cut the next groove.

`Q` is the start angle in thousandths of a degree on FANUC, without a decimal point.

**In KAIJU:** [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading the face in passes - Fagor](../../lathe/fagor/face_thread_cycle_fagor.md) `G87`, [Threading, single pass - Haas](../../lathe/haas/thread_cycle_haas.md) `G92`, [Threading in passes, one or more starts - Syntec](../../lathe/syntec/thread_passes_cycle_syntec.md) `G76`, [Threading, one pass, one or more starts - Syntec](../../lathe/syntec/thread_cycle_syntec.md) `G92`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | How starts are set | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G92` | `Q` start angle | p. 37 |
| Haas lathe | `G92` | `Q` start angle | p. 355 |
| Mitsubishi lathe | `G78` | `Q` start angle | p. 376 |
| Siemens | `CYCLE97` | `NUMT` starts | Cycles, p. 327 |
| Siemens | `CYCLE98` | `NUMT` starts | Cycles, p. 335 |
| Siemens | `CYCLE99` | Number of starts, or which one to cut | Job Planning, p. 699 |
| Heidenhain | `831` | Number of thread grooves | p. 649 |
| Heidenhain CNC PILOT | `G31` | Number of threads | p. 326 |
| Fagor 8055 lathe | `G86` | `V` starts, or one line per start with the angle `W` | p. 189-190 |
| NUM Flexium | `G33` | `F` starts; every start is cut to one depth before going deeper | p. 245-249 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 37. [All manuals](../manuals.md)
