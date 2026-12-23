# Roughing along Z

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

1. Move in by the depth of cut, U in the first line.
2. Feed along Z until the shape is reached.
3. Pull away at 45° by R.
4. Rapid back and move in again. Repeat to the bottom.
5. Follow the shape once, leaving the finishing stock U and W.

The shape is written between the lines named by `P` and `Q`. It must keep getting bigger toward the chuck.

Some older or simpler controls write it all in one line, with `D` for the depth of cut.

**In KAIJU:** [OD/ID roughing, two-block - FANUC](../../lathe/fanuc/roughingTwoBlock.md) `G71`, [OD/ID roughing - Centroid](../../lathe/centroid/rough_cycle_centroid.md) `G71`, [OD/ID roughing - Haas](../../lathe/haas/rough_cycle_haas.md) `G71`, [Roughing along Z, to a shape - Mazak](../../lathe/mazak/rough_cycle_mazak.md) `G71`, [Roughing along Z, to a shape - Mitsubishi](../../lathe/mitsubishi/rough_cycle_mitsubishi.md) `G71`

**Not supported in KAIJU yet, and why:** [Roughing along Z, to a shape - Fagor](../../lathe/fagor/rough_cycle_fagor.md) `G68`, [Roughing along Z, to a shape - LinuxCNC](../../lathe/linuxcnc/rough_cycle_linuxcnc.md) `G71`, [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G64`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G71` | Type I: the `P` line moves X only | p. 52 |
| Haas lathe | `G71` | One line with `D`, or two lines | p. 327 |
| Mazak | `G71` |  | p. 14-9 |
| Mitsubishi lathe | `G71` |  | p. 386 |
| Syntec lathe | `G73` | System C number | PDF p. 80 |
| Centroid lathe | `G71` |  | PDF p. 13 |
| Mach4 lathe | `G71` |  | PDF p. 36 |
| EMCO (FANUC 31i trainer) | `G73` | System C number | PDF p. 351 |
| LinuxCNC | `G71` | Shape in a subroutine named by `Q`; `I` depth, `R` retract | web page |
| Fagor 8055 lathe | `G68` | `C` depth, `D` pull-away; without `D` it follows the shape | p. 154-159 |
| NUM Flexium | `G64` | `P` depth; follows the shape instead of pulling away at 45° | p. 256-266 |
| Okuma lathe | `G85` | Shape named after `N`, from a code list | code list only |
| Heidenhain CNC PILOT | `G810` |  | p. 213 |
| Heidenhain | `810` |  | p. 554 |
| FANUC MANUAL GUIDE i | `G1120` |  | p. 488 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 52. [All manuals](../manuals.md)
