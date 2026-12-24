# Holes in the face, off center

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

1. Turn the part to the angle C, lock the spindle if an M code is given, and rapid to R.
2. Feed in to the depth. With `Q` it pecks, as on a mill.
3. Come back out: at rapid for drilling, reversed at feed for tapping, and at twice the feed for boring on FANUC.

Then unlock, turn to the next angle and repeat.

The moves in the hole are the same as on a mill: see the pages for [drilling](../holes/drill.md), [pecking](../holes/highSpeedPeck.md), [tapping](../holes/tapping.md) and [boring](../holes/boringFastOut.md).

**In KAIJU:** [Face drilling - FANUC](../../lathe/fanuc/faceDrilling.md) `G83`, [Face drilling, out after each peck - FANUC](../../lathe/fanuc/face_peck_cycle_fanuc.md) `G83.6`, [Face tapping - FANUC](../../lathe/fanuc/faceTapping.md) `G84`, [Face boring - FANUC](../../lathe/fanuc/faceBoring.md) `G85`, [Face drilling, out after each peck - Centroid](../../lathe/centroid/face_peck_cycle_centroid.md) `G83`, [Face tapping - Centroid](../../lathe/centroid/face_tap_cycle_centroid.md) `G84`, [Face boring, out at the feed - Centroid](../../lathe/centroid/face_bore_cycle_centroid.md) `G85`, [Holes in the face with a live tool, drilled or tapped - Fagor](../../lathe/fagor/face_drill_tap_cycle_fagor.md) `G60`, [Drilling - Haas](../../lathe/haas/drilling.md) `G81`, [Spot drilling - Haas](../../lathe/haas/spotDrilling.md) `G82`, [Face peck drilling - Haas](../../lathe/haas/face_peck_cycle_haas.md) `G83`, [Face tapping - Haas](../../lathe/haas/face_tap_cycle_haas.md) `G84`, [Face boring - Haas](../../lathe/haas/face_bore_cycle_haas.md) `G85`, [Boring, spindle stop - Haas](../../lathe/haas/stopBoring.md) `G86`, [Face boring, out by hand - Haas](../../lathe/haas/face_manual_bore_cycle_haas.md) `G87`, [Face boring, dwell, out by hand - Haas](../../lathe/haas/face_dwell_manual_bore_cycle_haas.md) `G88`, [Boring, dwell - Haas](../../lathe/haas/dwellBoring.md) `G89`, [Face tapping, live tool - Haas](../../lathe/haas/face_live_tap_cycle_haas.md) `G95`, [Face tapping, left hand - Haas](../../lathe/haas/face_left_tap_cycle_haas.md) `G184`, [Face tapping, live tool, left hand - Haas](../../lathe/haas/face_live_left_tap_cycle_haas.md) `G186`, [Face drilling, out after each peck - Mach4](../../lathe/mach4/face_drill_cycle_mach4.md) `G83`, [Face tapping - Mach4](../../lathe/mach4/face_tap_cycle_mach4.md) `G84`, [Face boring, out at twice the feed - Mach4](../../lathe/mach4/face_bore_cycle_mach4.md) `G85`, [Face drilling - Mazak](../../lathe/mazak/face_drill_cycle_mazak.md) `G83`, [Face drilling, out after each peck - Mazak](../../lathe/mazak/face_peck_cycle_mazak.md) `G83`, [Face tapping - Mazak](../../lathe/mazak/face_tap_cycle_mazak.md) `G84`, [Face tapping, tap and feed locked together - Mazak](../../lathe/mazak/face_sync_tap_cycle_mazak.md) `G84.2`, [Face boring - Mazak](../../lathe/mazak/face_bore_cycle_mazak.md) `G85`, [Drilling, special format - Mitsubishi](../../lathe/mitsubishi/face_plain_drill_cycle_mitsubishi.md) `G81`, [Drilling with a wait at the bottom, special format - Mitsubishi](../../lathe/mitsubishi/face_spot_cycle_mitsubishi.md) `G82`, [Face drilling - Mitsubishi](../../lathe/mitsubishi/face_drill_cycle_mitsubishi.md) `G83`, [Drilling, out after each peck, special format - Mitsubishi](../../lathe/mitsubishi/face_peck_cycle_mitsubishi.md) `G83`, [Step drilling with a wait after every peck, special format - Mitsubishi](../../lathe/mitsubishi/face_step_drill_cycle_mitsubishi.md) `G83.1`, [Face deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/face_deep_drill_cycle_mitsubishi.md) `G83.2`, [Face tapping, out after each peck - Mitsubishi](../../lathe/mitsubishi/face_deep_tap_cycle_mitsubishi.md) `G84`, [Tapping, special format - Mitsubishi](../../lathe/mitsubishi/face_mill_tap_cycle_mitsubishi.md) `G84`, [Face tapping - Mitsubishi](../../lathe/mitsubishi/face_tap_cycle_mitsubishi.md) `G84`, [Face tapping, left hand - Mitsubishi](../../lathe/mitsubishi/face_left_tap_cycle_mitsubishi.md) `G84.1`, [Tapping, tap and feed locked together, special format - Mitsubishi](../../lathe/mitsubishi/face_sync_tap_cycle_mitsubishi.md) `G84.2`, [Face boring - Mitsubishi](../../lathe/mitsubishi/face_bore_cycle_mitsubishi.md) `G85`, [Boring, out at the same feed, special format - Mitsubishi](../../lathe/mitsubishi/face_feed_bore_cycle_mitsubishi.md) `G85`, [Boring with a wait, out at the same feed, special format - Mitsubishi](../../lathe/mitsubishi/face_dwell_bore_cycle_mitsubishi.md) `G89`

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
