# Roughing by repeating the shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

*For castings and forgings that already have roughly the right shape.*

1. Rapid away from the part by U and W, plus the finishing stock.
2. Rapid down to the shape and follow it.
3. Rapid back to a start point one step closer and follow the shape again.
4. Repeat R times. The last pass leaves the finishing stock.
5. Rapid back to the start.

**In KAIJU:** [Pattern roughing, two-block - FANUC](../../lathe/fanuc/patternTwoBlock.md) `G73`, [Pattern roughing - Centroid](../../lathe/centroid/repeat_shape_cycle_centroid.md) `G73`, [Pattern roughing - Haas](../../lathe/haas/repeat_shape_cycle_haas.md) `G73`, [Roughing by repeating the shape - Mitsubishi](../../lathe/mitsubishi/repeat_shape_cycle_mitsubishi.md) `G73`

**Not supported in KAIJU yet, and why:** [Roughing by repeating the shape - Fagor](../../lathe/fagor/repeat_shape_cycle_fagor.md) `G66`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G73` |  | p. 70 |
| Haas lathe | `G73` | One line: `I K` shift, `D` passes | p. 333 |
| Mazak | `G73` |  | p. 14-16 |
| Mitsubishi lathe | `G73` |  | p. 406 |
| Syntec lathe | `G75` | System C number | PDF p. 91 |
| Centroid lathe | `G73` |  | PDF p. 16 |
| EMCO (FANUC 31i trainer) | `G75` | System C number | PDF p. 355 |
| Fagor 8055 lathe | `G66` | `I` stock to take off, `C` depth of each pass | p. 148-152 |
| Okuma lathe | `G86` | From a code list | code list only |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 70. [All manuals](../manuals.md)
