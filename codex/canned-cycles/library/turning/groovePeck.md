# Grooving in pecks

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

1. Start above the groove, at the first Z.
2. Feed in by P.
3. Back off by R to break the chip.
4. Feed in by a further P. Repeat until X.
5. Move away from the wall if a relief is given, and rapid out.
6. Move along by Q and start again, until Z. Then rapid back to the start.

Without `Z` and `Q` it cuts one groove, or parts off. On most controls `P` and `Q` are written without a decimal point.

**In KAIJU:** [OD/ID peck grooving, two-block - FANUC](../../lathe/fanuc/groovingTwoBlock.md) `G75`, [Pecking or grooving into the side - Centroid](../../lathe/centroid/groove_cycle_centroid.md) `G75`, [Pecking or grooving into the side - EMCO](../../lathe/emco/groove_cycle_emco.md) `G77`, [OD/ID peck grooving - Haas](../../lathe/haas/groove_cycle_haas.md) `G75`, [Pecking a groove into the side - Mazak](../../lathe/mazak/groove_cycle_mazak.md) `G75`, [Pecking a groove into the side - Mitsubishi](../../lathe/mitsubishi/groove_cycle_mitsubishi.md) `G75`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G75` |  | p. 80 |
| Haas lathe | `G75` | One line: `I` peck in X, `K` step in Z | p. 338 |
| Mazak | `G75` |  | p. 14-24 |
| Mitsubishi lathe | `G75` |  | p. 414 |
| Syntec lathe | `G77` | System C number | PDF p. 98 |
| Centroid lathe | `G75` |  | PDF p. 19 |
| EMCO (FANUC 31i trainer) | `G77` | System C number | PDF p. 357 |
| Okuma lathe | `G73` | From a code list | code list only |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 80. [All manuals](../manuals.md)
