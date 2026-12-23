# Box facing

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The box turned on its side: rapid along Z, feed toward the center, feed back, rapid out.](boxFacing.svg)

1. Rapid along Z to the depth.
2. Feed in to X.
3. Feed back to the start Z.
4. Rapid out to the start X.

FANUC has three code lists. The code above is system A; system B uses `G79` and system C uses `G24`.

**In KAIJU:** [Facing, single pass - FANUC system A](../../lathe/fanuc/facing.md) `G94`, [Facing, one pass - Centroid](../../lathe/centroid/face_cycle_centroid.md) `G94`, [Facing, single pass - Haas](../../lathe/haas/face_cycle_haas.md) `G94`, [Facing, one box - Mazak](../../lathe/mazak/face_cycle_mazak.md) `G94`, [Facing, one box - Mitsubishi](../../lathe/mitsubishi/face_cycle_mitsubishi.md) `G94`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G94` | System A; `G79` in system B | p. 43 |
| Haas lathe | `G94` |  | p. 357 |
| Mazak | `G94` |  | p. 14-6 |
| Mitsubishi lathe | `G79` | Or `G94`, by code list | p. 380 |
| Syntec lathe | `G24` | System C number | PDF p. 36 |
| Centroid lathe | `G94` |  | PDF p. 26 |
| Mitsubishi | `G176` | Mill with a turning table | p. 443 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 43. [All manuals](../manuals.md)
