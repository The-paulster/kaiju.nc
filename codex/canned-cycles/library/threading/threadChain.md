# Chain of threads

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Several threads, straight or tapered, are cut in one go without stopping between them.](threadChain.svg)

1. Rapid in to the depth of the pass.
2. Cut all the threads in one move, changing lead and slope at each point.
3. Rapid out.
4. Rapid back, go deeper and repeat.

The points 1 to 4 each have a Z and a diameter. Each stretch has its own pitch.

The points lie on the outside of the part. The depth is a word of its own, `TDEP`; `APP` and `ROP` are the run-in and run-out.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE98` |  | Job Planning, p. 702 |
| Siemens | `CYCLE98` |  | Cycles, p. 338 |
| Heidenhain CNC PILOT | `G31` | Threads along a written shape | p. 326 |
| NUM Flexium | `G38` | You write each thread as a move, and the passes in a loop | p. 251 |
| Okuma lathe | `G88` | Meaning from a code list | code list only |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, p. 702. [All manuals](../manuals.md)
