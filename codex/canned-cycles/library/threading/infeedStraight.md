# Infeed straight in

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip goes straight down the middle, so both edges cut at once.](infeedStraight.svg)

- Cut the first pass in the middle.
- Move straight in and cut again, on both sides.

Simple and accurate for small threads. On large ones the wide chip can cause chatter. The passes can shrink, as drawn, or be equal.

**In KAIJU:** [Threading in passes - Centroid](../../lathe/centroid/thread_passes_cycle_centroid.md) `G76`, [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading in passes - LinuxCNC](../../lathe/linuxcnc/thread_passes_cycle_linuxcnc.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` | Tool angle 00 | p. 82 |
| Mitsubishi lathe | `G76` | Tool angle 0 | p. 416 |
| Haas lathe | `G76` | `A0`, or no `A` | p. 341 |
| Centroid lathe | `G76` | Angle 0 | PDF p. 20 |
| Heidenhain CNC PILOT | `G31` | `GH0` | p. 326 |
| Siemens | `CYCLE99` | Infeed angle 0 | Job Planning, p. 699 |
| Siemens | `CYCLE97` | `IANG` at 0 | Cycles, p. 327 |
| FANUC MANUAL GUIDE i | `G1140` | `BOTH.A` or `BOTH.D` | p. 559 |
| Fagor 8055 lathe | `G86` | `H0`, or `A0` | p. 189-190 |
| NUM Flexium | `G33` | Without `EB` | p. 245-248 |
| LinuxCNC | `G76` | `Q0` | web page |
| FANUC lathe | `G92` | One line per pass | p. 37 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 82. [All manuals](../manuals.md)
