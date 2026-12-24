# Infeed on both sides in turn, equal passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip swaps sides and goes in by the same depth every pass.](infeedAlternateEven.svg)

- Cut the first pass toward one side.
- Move in by the same depth and across to the other side.
- Repeat to the full depth.

**In KAIJU:** [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE97` | Negative `IANG`, `VARI` 1 or 2 | Cycles, p. 332-333 |
| Siemens | `CYCLE99` | Linear, alternating flanks | Job Planning, p. 699 |
| Haas lathe | `G76` | `P4`: double edge cutting; the page doesn't show the path | p. 343 |
| Mach4 lathe | `G76` | `K3` | PDF p. 37 |
| FANUC MANUAL GUIDE i | `G1140` | `STAG.D` | p. 559 |
| Heidenhain CNC PILOT | `G31` | `GV1`, `3` or `5` with `GH3` | p. 326 |
| Fagor 8055 lathe | `G86` | Negative `B`, with `H5` | p. 188-191 |

Drawn by KAIJU from the description in Siemens Cycles manual, 11/2006, p. 332-333. [All manuals](../manuals.md)
