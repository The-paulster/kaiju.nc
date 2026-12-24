# Infeed along one side, equal passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip slides down one side and every pass goes in by the same depth.](infeedOneSideEven.svg)

- Cut the first pass.
- Move in along one side by the same depth each time.

The last passes remove much more metal than the first ones, because the groove gets wider as it gets deeper.

**In KAIJU:** [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` | `P3`, in the Series 10/11 format | p. 275 |
| Haas lathe | `G76` | `P3` | p. 343 |
| Mach4 lathe | `G76` | `K2` | PDF p. 37 |
| Heidenhain CNC PILOT | `G31` | `GV1`, `3` or `5` with `GH1` or `GH2` | p. 326 |
| Siemens | `CYCLE99` | Linear | Job Planning, p. 699 |
| Siemens | `CYCLE97` | `VARI` 1 or 2 | Cycles, p. 327 |
| Heidenhain | `832` | `Q468` at 1 | p. 654 |
| FANUC MANUAL GUIDE i | `G1140` | `SING.D` | p. 559 |
| Fagor 8055 lathe | `G86` | Negative `B`, with `H1` or `H3` | p. 188-191 |
| NUM Flexium | `G33` | `ES` passes, with the angle `EB` | p. 245-248 |
| LinuxCNC | `G76` | `R1.` with `Q29.5` | web page |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 275. [All manuals](../manuals.md)
