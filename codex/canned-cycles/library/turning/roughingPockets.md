# Roughing along Z, with hollows

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same roughing on a shape that dips, so the tool goes down into each hollow.](roughingPockets.svg)

1. Move in by the depth of cut, U in the first line.
2. Feed along Z until the shape is reached.
3. Feed up along the shape to the last layer.
4. Rapid back. Repeat down to the top of the hollow.
5. Move to the hollow and feed down into it.
6. Clear it layer by layer in the same way.
7. Follow the whole shape once, leaving the finishing stock U and W.

FANUC calls this type II, and the `P` line must move both X and Z (`W0` is enough).

**In KAIJU:** [OD/ID roughing, two-block - FANUC](../../lathe/fanuc/roughingTwoBlock.md) `G71`, [OD/ID roughing - Haas](../../lathe/haas/rough_cycle_haas.md) `G71`, [Roughing along Z, to a shape - Mazak](../../lathe/mazak/rough_cycle_mazak.md) `G71`, [Roughing along Z, to a shape - Mitsubishi](../../lathe/mitsubishi/rough_cycle_mitsubishi.md) `G71`

**Not supported in KAIJU yet, and why:** [Roughing along Z, to a shape - Fagor](../../lathe/fagor/rough_cycle_fagor.md) `G68`, [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G63`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G71` | Type II: X and Z in the `P` line | p. 55-58 |
| Haas lathe | `G71` | Type II: X and Z in the `P` line | p. 329 |
| Mazak | `G71` |  | p. 14-9 |
| Mitsubishi lathe | `G71` | By the first line of the shape or a parameter | p. 386 |
| Syntec lathe | `G73` |  | PDF p. 80 |
| Siemens | `CYCLE95` | Hollows come after the rest, with their own feed `FF2` | Cycles, p. 313 |
| Fagor 8055 lathe | `G68` | Hollows come after the rest; `K` feed going down into them | p. 154-159 |
| NUM Flexium | `G63` | `EF` feed going down | p. 276-281 |
| Heidenhain CNC PILOT | `G810` | A word turns hollows on or off | p. 213 |
| Heidenhain | `810` | `Q487=1` allows plunging into hollows | p. 556-557 |

**Close, but a variation of its own:** cycles 813 and 814 treat a single hollow as a [plunge cut](roughingPlunge.md).

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 55-58. [All manuals](../manuals.md)
