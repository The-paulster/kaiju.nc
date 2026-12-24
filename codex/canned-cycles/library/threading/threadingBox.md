# One thread pass

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

1. Rapid in to X.
2. Cut the thread with the feed locked to the spindle. Near the end pull out on a slope that ends at Z.
3. Rapid out to the start X.
4. Rapid back to the start Z.

It stays on: each new line with only `X` cuts the next pass. `F` is the lead.

FANUC has three code lists. The code above is system A; system B uses `G78` and system C uses `G21`.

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
