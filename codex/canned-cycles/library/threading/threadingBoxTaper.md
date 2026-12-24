# One thread pass, taper

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same pass on a cone.](threadingBoxTaper.svg)

1. Rapid in to X plus the taper R.
2. Cut the thread along the slope toward X Z. Near the end pull out, and be clear of the thread at Z.
3. Rapid out to the start X.
4. Rapid back to the start Z.

R is the difference in radius from the end of the thread to the start of the move. Haas and Mazak use `I`.

**In KAIJU:** [Threading, single pass - FANUC system A](../../lathe/fanuc/threading.md) `G92`, [Threading, single pass - Haas](../../lathe/haas/thread_cycle_haas.md) `G92`, [Threading, one pass - Mazak](../../lathe/mazak/thread_cycle_mazak.md) `G92`, [Threading, one pass - Mitsubishi](../../lathe/mitsubishi/thread_cycle_mitsubishi.md) `G92`, [Threading, one pass, one or more starts - Syntec](../../lathe/syntec/thread_cycle_syntec.md) `G92`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G92` | System A; `G78` in system B | p. 37 |
| Haas lathe | `G92` |  | p. 355 |
| Mazak | `G92` |  | p. 14-4 |
| Mitsubishi lathe | `G78` | Or `G92`, by code list | p. 376 |
| Syntec lathe | `G21` | System C number | PDF p. 31 |
| Centroid lathe | `G92` | Pulls out after Z | PDF p. 24 |
| Mitsubishi | `G175` | Mill with a turning table | p. 439 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 37. [All manuals](../manuals.md)
