# Threading in passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

1. Rapid to the depth of the first cut.
2. Cut the thread, and pull out near the end if a chamfer is set.
3. Rapid out.
4. Rapid back, go a little deeper, and repeat. The finishing passes come last.

On FANUC, `P` in the first line is three pairs of digits: finishing passes, pull-out length and tool angle. In the second line `P` is the height of the thread and `Q` the first cut, both without a decimal point.

How the tool moves in between passes is a style of its own: see [one side](infeedOneSide.md), [both sides in turn](infeedAlternate.md), [beside the center line](infeedBesideCenter.md) and [straight in](infeedStraight.md).

**In KAIJU:** [Threading, two-block - FANUC](../../lathe/fanuc/threadingTwoBlock.md) `G76`, [Threading in passes - Centroid](../../lathe/centroid/thread_passes_cycle_centroid.md) `G76`, [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`, [Threading in passes - grblHAL](../../lathe/grblhal/thread_passes_cycle_grblhal.md) `G76`, [Threading in passes - Haas](../../lathe/haas/thread_passes_cycle_haas.md) `G76`, [Threading in passes - LinuxCNC](../../lathe/linuxcnc/thread_passes_cycle_linuxcnc.md) `G76`, [Threading in passes - Mach4](../../lathe/mach4/thread_passes_cycle_mach4.md) `G76`, [Threading in passes - Mazak](../../lathe/mazak/thread_passes_cycle_mazak.md) `G76`, [Threading in passes, two lines - Mitsubishi](../../lathe/mitsubishi/thread_passes_cycle_mitsubishi.md) `G76`, [Threading in passes, special one-line format - Mitsubishi](../../lathe/mitsubishi/thread_passes_one_line_cycle_mitsubishi.md) `G76`, [Threads at once from several turrets, one-line format - Mitsubishi](../../lathe/mitsubishi/thread_two_tools_cycle_mitsubishi.md) `G76.1`, [Threading in passes, one or more starts - Syntec](../../lathe/syntec/thread_passes_cycle_syntec.md) `G76`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` |  | p. 82 |
| Haas lathe | `G76` | One line: `K` height, `D` first cut, `A` angle | p. 341 |
| Mazak | `G76` |  | p. 14-27 |
| Mitsubishi lathe | `G76` |  | p. 416 |
| Syntec lathe | `G78` | System C number | PDF p. 101 |
| Centroid lathe | `G76` |  | PDF p. 20 |
| Mach4 lathe | `G76` |  | PDF p. 37 |
| EMCO (FANUC 31i trainer) | `G78` | System C number | PDF p. 358 |
| LinuxCNC | `G76` | `P` pitch, `I J K` for the depths | web page |
| Siemens | `CYCLE99` |  | Job Planning, p. 699 |
| Siemens | `CYCLE97` |  | Cycles, p. 327 |
| Heidenhain | `831` | 832 adds tapers and run-out | p. 649 |
| Heidenhain CNC PILOT | `G31` |  | p. 326 |
| FANUC MANUAL GUIDE i | `G1140` |  | p. 559 |
| Fagor 8055 lathe | `G86` | `I` height, `B` first cut, `J` pull-out | p. 187-192 |
| NUM Flexium | `G33` | `P` height, `S` number of passes, `R` pull-out | p. 245-250 |
| Okuma lathe | `G71` | From a code list | code list only |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 82. [All manuals](../manuals.md)
