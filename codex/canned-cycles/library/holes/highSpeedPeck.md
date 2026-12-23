# Peck drilling, chip break

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill stays in the hole and backs off a little after each peck, just enough to break the chip.](highSpeedPeck.svg)

***d** is the small distance the drill backs off. It's drawn larger than it really is.*

1. Rapid over the hole, then down to R.
2. Feed down by Q.
3. Rapid back by d, which breaks the chip.
4. Feed down to a further Q below the last depth. Repeat 3 and 4 until Z.
5. Rapid up to R (`G99`) or the start height (`G98`).

**In KAIJU:** [High-speed peck drilling - FANUC](../../mill/fanuc/highSpeedPeck.md) `G73`, [High-speed peck drilling - Haas](../../mill/haas/chip_break_cycle_haas.md) `G73`, [Face drilling - Mazak](../../lathe/mazak/face_drill_cycle_mazak.md) `G83`, [Side drilling - Mazak](../../lathe/mazak/side_drill_cycle_mazak.md) `G87`, [Face drilling - Mitsubishi](../../lathe/mitsubishi/face_drill_cycle_mitsubishi.md) `G83`, [Step drilling with a wait after every peck, special format - Mitsubishi](../../lathe/mitsubishi/face_step_drill_cycle_mitsubishi.md) `G83.1`, [Side drilling - Mitsubishi](../../lathe/mitsubishi/side_drill_cycle_mitsubishi.md) `G87`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G87`

## Known to use this style

| Control | Code | What sets the distance d | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G73` | Parameter 5114 | p. 42 |
| Haas | `G73` | Setting 22 | p. 350 |
| Mitsubishi | `G73` |  | p. 394 |
| Siemens, ISO mode | `G73` |  | PDF p. 98 |
| Hurco | `G73` |  | PDF p. 433 |
| Centroid | `G73` | `G10 P73 R…` | PDF p. 19 |
| Centroid | `G173` | For a tilted head | p. 12-31 |
| Syntec | `G73` |  | PDF p. 103 |
| Mach4 | `G73` | 0.100 in | PDF p. 39 |
| Mach4 lathe | `G73.1` |  | PDF p. 51 |
| LinuxCNC | `G73` |  | web page |
| Tormach | `G73` |  | web page |
| grblHAL | `G73` |  | web page |
| MASSO | `G73` |  | web page |
| NUM Flexium | `G87` | `EP`; it also waits `EF` at each depth | p. 227-229 |
| FANUC MANUAL GUIDE i | `G1001` | Type `H SPED` | p. 337 |
| Heidenhain | `203` | `Q256`, with `Q213` breaks | p. 86 |
| FANUC lathe | `G83` | `G83` with parameter 5101 bit 2 at 0 | p. 93 |
| FANUC lathe | `G83.5`, `G87.5` | Parameter 5114; `G87.5` is on the side | p. 93 |
| Mitsubishi lathe | `G83.1` | Parameter 8012; waits `P` at each depth | p. 491 |

**Close, but a variation of its own:** Mazak `G73` and Siemens `CYCLE83` feed back instead of using rapid. Hurco BNC `G87` and NUM `G87` without `EP` only wait.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 42. [All manuals](../manuals.md)
