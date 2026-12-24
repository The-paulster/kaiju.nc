# Roughing along X

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

1. Move along Z by the depth of cut, W in the first line.
2. Feed toward the center until the shape is reached.
3. Pull away at 45° by R.
4. Rapid out and move over again. Repeat to the last layer.
5. Follow the shape once, leaving the finishing stock.

**In KAIJU:** [Facing roughing, two-block - FANUC](../../lathe/fanuc/facingTwoBlock.md) `G72`, [Facing roughing - Centroid](../../lathe/centroid/face_rough_cycle_centroid.md) `G72`, [Facing roughing - Haas](../../lathe/haas/face_rough_cycle_haas.md) `G72`, [Roughing along X, to a shape - Mazak](../../lathe/mazak/face_rough_cycle_mazak.md) `G72`, [Roughing along X, to a shape - Mitsubishi](../../lathe/mitsubishi/face_rough_cycle_mitsubishi.md) `G72`

**Not supported in KAIJU yet, and why:** [Roughing along X, to a shape - Fagor](../../lathe/fagor/face_rough_cycle_fagor.md) `G69`, [Roughing along X, to a shape - LinuxCNC](../../lathe/linuxcnc/face_rough_cycle_linuxcnc.md) `G72`, [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G64`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G72` |  | p. 66 |
| Haas lathe | `G72` | One line with `D`, or two lines with `W R` | p. 329 |
| Mazak | `G72` |  | p. 14-14 |
| Mitsubishi lathe | `G72` |  | p. 404 |
| Syntec lathe | `G74` | System C number | PDF p. 87 |
| Centroid lathe | `G72` |  | PDF p. 14 |
| EMCO (FANUC 31i trainer) | `G74` | System C number | PDF p. 353 |
| LinuxCNC | `G72` |  | web page |
| Siemens | `CYCLE95` | Machining type set to face; follows the shape instead of pulling away at 45° | Cycles, p. 313 |
| Fagor 8055 lathe | `G69` | `C` depth, `D` pull-away; without `D` it follows the shape | p. 161-167 |
| NUM Flexium | `G64` | `R` depth; follows the shape instead of pulling away at 45° | p. 256-266 |
| Okuma lathe | `G85` | With `G82` for the shape, from a code list | code list only |
| Heidenhain CNC PILOT | `G820` |  | p. 213 |
| Heidenhain | `820` |  | p. 581 |
| FANUC MANUAL GUIDE i | `G1122` | Facing direction | p. 496 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 66. [All manuals](../manuals.md)
