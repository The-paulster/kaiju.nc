# Holes in the face, off center

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

1. Turn the part to the angle C, lock the spindle if an M code is given, and rapid to R.
2. Feed in to the depth. With `Q` it pecks, as on a mill.
3. Come back out: at rapid for drilling, reversed at feed for tapping, and at twice the feed for boring on FANUC.

Then unlock, turn to the next angle and repeat.

The moves in the hole are the same as on a mill: see the pages for [drilling](../holes/drill.md), [pecking](../holes/highSpeedPeck.md), [tapping](../holes/tapping.md) and [boring](../holes/boringFastOut.md).

**In KAIJU:** [Face drilling - FANUC](../../lathe/fanuc/faceDrilling.md) `G83`, [Face tapping - FANUC](../../lathe/fanuc/faceTapping.md) `G84`, [Face boring - FANUC](../../lathe/fanuc/faceBoring.md) `G85`

## Known to use this style

| Control | Code | Drill, tap, bore | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G83` | `G83` drill, `G84` tap, `G85` bore | p. 93 |
| Haas lathe | `G81` | `G81` to `G89`; `G95` for rigid tapping | p. 345 |
| Mitsubishi lathe | `G83` | `G83`, `G84`, `G85` | p. 440 |
| Mazak | `G83` | `G83`, `G84`, `G85` | p. 14-40 |
| Syntec lathe | `G83` | `G83`, `G84`, `G85` | PDF p. 108 |
| Centroid lathe | `G83` | On the center line | PDF p. 21 |
| Mach4 lathe | `G83` |  | PDF p. 40 |
| EMCO (FANUC 31i trainer) | `G83` |  | PDF p. 360 |
| Fagor 8055 lathe | `G60` | Drill or tap; `Q` first angle, `A` step, `J` how many | p. 204-207 |
| Okuma lathe | `G181` | `G181` to `G189`, from a code list | code list only |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 93. [All manuals](../manuals.md)
