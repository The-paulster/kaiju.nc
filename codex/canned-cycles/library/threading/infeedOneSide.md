# Infeed along one side, shrinking passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip slides down one side of the thread, and each pass is shallower so every pass removes the same amount.](infeedOneSide.svg)

*Pass n goes to a depth of the first cut times the square root of n.*

- Cut the first pass.
- Move in along the right-hand side, so the tool cuts mostly with one edge.
- Repeat with thinner and thinner passes. A smallest cut can be set.

**In KAIJU:** [Threading, two-block - FANUC](../../lathe/fanuc/threadingTwoBlock.md) `G76`, [Threading in passes - Centroid](../../lathe/centroid/thread_passes_cycle_centroid.md) `G76`, [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading the face in passes - Fagor](../../lathe/fagor/face_thread_cycle_fagor.md) `G87`, [Threading in passes - grblHAL](../../lathe/grblhal/thread_passes_cycle_grblhal.md) `G76`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - LinuxCNC](../../lathe/linuxcnc/thread_passes_cycle_linuxcnc.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`, [Threading in passes - Mazak](../../lathe/mazak/thread_passes_cycle_mazak.md) `G76`, [Threading in passes, two lines - Mitsubishi](../../lathe/mitsubishi/thread_passes_cycle_mitsubishi.md) `G76`, [Threading in passes, special one-line format - Mitsubishi](../../lathe/mitsubishi/thread_passes_one_line_cycle_mitsubishi.md) `G76`, [Threads at once from several turrets, one-line format - Mitsubishi](../../lathe/mitsubishi/thread_two_tools_cycle_mitsubishi.md) `G76.1`, [Threading in passes, one or more starts - Syntec](../../lathe/syntec/thread_passes_cycle_syntec.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` | `Q` first cut, and the tool angle in `P`. `P1` in the Series 10/11 format (p. 275) | p. 82 |
| Mitsubishi lathe | `G76` | Always | p. 416 |
| Haas lathe | `G76` | `P1` | p. 343 |
| Mach4 lathe | `G76` | `K0` | PDF p. 37 |
| Mazak | `G76` |  | p. 14-27 |
| Heidenhain CNC PILOT | `G31` | `GV0` with `GH1` or `GH2` | p. 326 |
| Siemens | `CYCLE99` | Degressive, one flank | Job Planning, p. 699 |
| Siemens | `CYCLE97` | `VARI` 3 or 4, with `IANG` | Cycles, p. 327 |
| Heidenhain | `832` | `Q468` at 0, with an infeed angle | p. 654 |
| FANUC MANUAL GUIDE i | `G1140` | `SING.A` | p. 559 |
| Fagor 8055 lathe | `G86` | `H1` one side, `H3` the other, or `A` at half the tool angle | p. 188-191 |
| NUM Flexium | `G33` | `S` passes, with the angle `EB` | p. 245-248 |
| LinuxCNC | `G76` | `R2.` with `Q` about 29.5 | web page |
| Centroid lathe | `G76` | With a thread angle | PDF p. 20 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 82. [All manuals](../manuals.md)
