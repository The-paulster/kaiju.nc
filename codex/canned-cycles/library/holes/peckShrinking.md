# Peck drilling, each peck smaller

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Full retract pecks that get smaller by J each time, but never smaller than K.](peckShrinking.svg)

*The deeper the hole, the harder it is to clear the chips, so the pecks get shorter.*

1. Rapid over the hole, then down to R.
2. Feed down by I, the first peck.
3. Rapid back up to R.
4. Rapid down to just above the last depth.
5. Feed down by the last peck less J. Once that would be smaller than K, every peck is K.
6. At Z, rapid out.

**In KAIJU:** [Holes in the face with a live tool, drilled or tapped - Fagor](../../lathe/fagor/face_drill_tap_cycle_fagor.md) `G60`, [Holes in the side with a live tool, drilled or tapped - Fagor](../../lathe/fagor/side_drill_tap_cycle_fagor.md) `G61`, [Drilling or tapping on the center line - Fagor](../../lathe/fagor/center_drill_tap_cycle_fagor.md) `G83`, [Face peck drilling - Haas](../../lathe/haas/face_peck_cycle_haas.md) `G83`, [Peck drilling - Haas](../../mill/haas/peck_cycle_haas.md) `G83`, [Side peck drilling - Haas](../../lathe/haas/side_peck_cycle_haas.md) `G243`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G83`

## Known to use this style

| Control | Code | How the peck shrinks | Where it's described |
| --- | --- | --- | --- |
| Haas | `G83` | `I` first, `J` less each time, `K` smallest | p. 359 |
| Haas lathe | `G83` | `I J K`, the same way | p. 347 |
| Siemens | `CYCLE83` | `_DAM` is the amount or a percentage, `_MDEP` the smallest with a percentage | Job Planning, p. 645 |
| Siemens | `CYCLE83` | `DAM` is the amount or a factor | Cycles, p. 48 |
| Heidenhain | `203` | `Q212` less each time, `Q205` smallest | p. 86 |
| Heidenhain | `205` | `Q212` less each time, `Q205` smallest | p. 95 |
| NUM Flexium | `G83` | `P` first, `Q` last, getting smaller step by step in between | p. 210-212 |
| Fagor 8055 lathe | `G83` | Each peck is the last one times `R`, `L` smallest | p. 177 |

**Close, but a variation of its own:** with chip-break retracts instead, see [Chip break, each peck smaller](chipBreakShrinking.md).

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 359. [All manuals](../manuals.md)
