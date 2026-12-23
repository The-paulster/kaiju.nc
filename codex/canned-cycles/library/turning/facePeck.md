# Face drilling or grooving in pecks

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

1. Start in front of the face, at the first X.
2. Feed in by Q.
3. Back off by R to break the chip.
4. Feed in by a further Q. Repeat until Z.
5. Move away from the wall if a relief is given, and rapid out.
6. Step over by P and start again, until X. Then rapid back to the start.

Without `X` and `P` it's plain peck drilling on the center line. On most controls `P` and `Q` are written without a decimal point.

**In KAIJU:** [Face peck drilling / grooving, two-block - FANUC](../../lathe/fanuc/faceGroovingTwoBlock.md) `G74`, [Pecking or grooving into the face - Centroid](../../lathe/centroid/face_groove_cycle_centroid.md) `G74`, [Pecking or grooving into the face - EMCO](../../lathe/emco/face_groove_cycle_emco.md) `G76`, [Face peck drilling / grooving - Haas](../../lathe/haas/face_groove_cycle_haas.md) `G74`, [Pecking into the face - Mazak](../../lathe/mazak/face_groove_cycle_mazak.md) `G74`, [Pecking into the face - Mitsubishi](../../lathe/mitsubishi/face_groove_cycle_mitsubishi.md) `G74`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G74` |  | p. 78 |
| Haas lathe | `G74` | One line: `I` step in X, `K` peck in Z | p. 335 |
| Mazak | `G74` |  | p. 14-21 |
| Mitsubishi lathe | `G74` |  | p. 412 |
| Syntec lathe | `G76` | System C number | PDF p. 95 |
| Centroid lathe | `G74` |  | PDF p. 17 |
| EMCO (FANUC 31i trainer) | `G76` | System C number | PDF p. 356 |
| Okuma lathe | `G74` | From a code list | code list only |
| Heidenhain CNC PILOT | `G74` | Peck drilling | p. 358 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 78. [All manuals](../manuals.md)
