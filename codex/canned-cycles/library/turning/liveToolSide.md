# Holes in the side of the part

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

1. Turn the part to the angle C, lock the spindle if an M code is given, and rapid to R.
2. Feed in to the depth. With `Q` it pecks, as on a mill.
3. Come back out: at rapid for drilling, reversed at feed for tapping, and at twice the feed for boring on FANUC.

Then unlock, turn to the next angle and repeat.

The moves in the hole are the same as on a mill: see the pages for [drilling](../holes/drill.md), [pecking](../holes/highSpeedPeck.md), [tapping](../holes/tapping.md) and [boring](../holes/boringFastOut.md).

**In KAIJU:** [Side drilling - FANUC](../../lathe/fanuc/sideDrilling.md) `G87`, [Side drilling, out after each peck - FANUC](../../lathe/fanuc/side_peck_cycle_fanuc.md) `G87.6`, [Side tapping - FANUC](../../lathe/fanuc/sideTapping.md) `G88`, [Side boring - FANUC](../../lathe/fanuc/sideBoring.md) `G89`, [Holes in the side with a live tool, drilled or tapped - Fagor](../../lathe/fagor/side_drill_tap_cycle_fagor.md) `G61`, [Side tapping, live tool - Haas](../../lathe/haas/side_tap_cycle_haas.md) `G195`, [Side tapping, live tool, left hand - Haas](../../lathe/haas/side_left_tap_cycle_haas.md) `G196`, [Side drilling - Haas](../../lathe/haas/side_drill_cycle_haas.md) `G241`, [Side spot drilling - Haas](../../lathe/haas/side_spot_cycle_haas.md) `G242`, [Side peck drilling - Haas](../../lathe/haas/side_peck_cycle_haas.md) `G243`, [Side boring - Haas](../../lathe/haas/side_bore_cycle_haas.md) `G245`, [Side boring, spindle stop - Haas](../../lathe/haas/side_stop_bore_cycle_haas.md) `G246`, [Side boring, out by hand - Haas](../../lathe/haas/side_manual_bore_cycle_haas.md) `G247`, [Side boring, dwell, out by hand - Haas](../../lathe/haas/side_dwell_manual_bore_cycle_haas.md) `G248`, [Side boring, dwell - Haas](../../lathe/haas/side_dwell_bore_cycle_haas.md) `G249`, [Side drilling, out after each peck - Mach4](../../lathe/mach4/side_drill_cycle_mach4.md) `G87`, [Side tapping - Mach4](../../lathe/mach4/side_tap_cycle_mach4.md) `G88`, [Side boring, out at twice the feed - Mach4](../../lathe/mach4/side_bore_cycle_mach4.md) `G89`, [Side drilling - Mazak](../../lathe/mazak/side_drill_cycle_mazak.md) `G87`, [Side drilling, out after each peck - Mazak](../../lathe/mazak/side_peck_cycle_mazak.md) `G87`, [Side tapping - Mazak](../../lathe/mazak/side_tap_cycle_mazak.md) `G88`, [Side tapping, tap and feed locked together - Mazak](../../lathe/mazak/side_sync_tap_cycle_mazak.md) `G88.2`, [Side boring - Mazak](../../lathe/mazak/side_bore_cycle_mazak.md) `G89`, [Side deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/side_deep_drill_cycle_mitsubishi.md) `G83.2`, [Side drilling - Mitsubishi](../../lathe/mitsubishi/side_drill_cycle_mitsubishi.md) `G87`, [Side tapping, out after each peck - Mitsubishi](../../lathe/mitsubishi/side_deep_tap_cycle_mitsubishi.md) `G88`, [Side tapping - Mitsubishi](../../lathe/mitsubishi/side_tap_cycle_mitsubishi.md) `G88`, [Side tapping, left hand - Mitsubishi](../../lathe/mitsubishi/side_left_tap_cycle_mitsubishi.md) `G88.1`, [Side boring - Mitsubishi](../../lathe/mitsubishi/side_bore_cycle_mitsubishi.md) `G89`

## Known to use this style

| Control | Code | Drill, tap, bore | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G87` | `G87` drill, `G88` tap, `G89` bore | p. 94 |
| Haas lathe | `G241` | `G241` to `G249`, one for each mill cycle | p. 383 |
| Mitsubishi lathe | `G87` | `G87`, `G88`, `G89` | p. 440 |
| Mazak | `G87` | `G87`, `G88`, `G89` | p. 14-40 |
| Syntec lathe | `G87` | `G87`, `G88`, `G89` | PDF p. 108 |
| Mach4 lathe | `G87` |  | PDF p. 41 |
| Fagor 8055 lathe | `G61` | Drill or tap; `Q` first angle, `A` step, `J` how many | p. 208-211 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 94. [All manuals](../manuals.md)
