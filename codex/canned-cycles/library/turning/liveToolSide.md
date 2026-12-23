# Holes in the side of the part

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

1. Turn the part to the angle C, lock the spindle if an M code is given, and rapid to R.
2. Feed in to the depth. With `Q` it pecks, as on a mill.
3. Come back out: at rapid for drilling, reversed at feed for tapping, and at twice the feed for boring on FANUC.

Then unlock, turn to the next angle and repeat.

The moves in the hole are the same as on a mill: see the pages for [drilling](../holes/drill.md), [pecking](../holes/highSpeedPeck.md), [tapping](../holes/tapping.md) and [boring](../holes/boringFastOut.md).

**In KAIJU:** [Side drilling - FANUC](../../lathe/fanuc/sideDrilling.md) `G87`, [Side tapping - FANUC](../../lathe/fanuc/sideTapping.md) `G88`, [Side boring - FANUC](../../lathe/fanuc/sideBoring.md) `G89`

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
