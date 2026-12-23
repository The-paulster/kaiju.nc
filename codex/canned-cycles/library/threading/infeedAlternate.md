# Infeed on both sides in turn, shrinking passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip swaps between the two sides, so both edges of the tool wear evenly.](infeedAlternate.svg)

- Cut the first pass toward one side.
- Move in and across to the other side.
- Swap sides every pass, going in less each time.

Often used for large threads and stringy metals. Some controls change sides every second pass.

**In KAIJU:** [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading the face in passes - Fagor](../../lathe/fagor/face_thread_cycle_fagor.md) `G87`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`, [Threading in passes, special one-line format - Mitsubishi](../../lathe/mitsubishi/thread_passes_one_line_cycle_mitsubishi.md) `G76`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE97` | Negative `IANG`, `VARI` 3 or 4 | Cycles, p. 332-333 |
| Siemens | `CYCLE99` | Degressive, alternating flanks | Job Planning, p. 699 |
| Haas lathe | `G76` | `P2`: double edge cutting; the page doesn't show the path | p. 343 |
| Mach4 lathe | `G76` | `K1` | PDF p. 37 |
| FANUC MANUAL GUIDE i | `G1140` | `STAG.A` | p. 559 |
| Heidenhain CNC PILOT | `G31` | `GV0` with `GH3` | p. 326 |
| Fagor 8055 lathe | `G86` | `H5` | p. 188-191 |

Drawn by KAIJU from the description in Siemens Cycles manual, 11/2006, p. 332-333. [All manuals](../manuals.md)
