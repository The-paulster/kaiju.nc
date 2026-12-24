# Peck drilling, first peck its own size

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The first peck has its own depth and all the later pecks share another.](peckFirstDifferent.svg)

*The code shown is Hurco's BNC form: three unsigned `Z` words for the total depth, the first peck and the other pecks.*

1. Rapid down to R, which is measured from the start height.
2. Feed down by the first peck.
3. Rapid back up to R.
4. Rapid down to just above the last depth.
5. Feed down by the second peck size. Repeat 3 to 5 until the full depth.
6. Rapid out.

**In KAIJU:** [Drilling or tapping on the center line - Fagor](../../lathe/fagor/center_drill_tap_cycle_fagor.md) `G83`, [Face deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/face_deep_drill_cycle_mitsubishi.md) `G83.2`, [Side deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/side_deep_drill_cycle_mitsubishi.md) `G83.2`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G83`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Hurco | `G83` | BNC mode: three `Z` words | PDF p. 442-444 |
| Mitsubishi lathe | `G83.2` | `I` first cut, `K` later cuts, `A` gap above the last depth, `Q` wait at the bottom, `J` wait at the return point | p. 462 |
| NUM Flexium | `G83` | `P` first peck, then `ES` equal pecks for the rest | p. 211 |
| Beckhoff | `SysDrillDeepHole` | `@P10` first feed depth | PDF p. 23 |

Drawn by KAIJU from the description in Hurco WinMax mill manual, 704-0116-501, PDF p. 442-444. [All manuals](../manuals.md)
