# Peck drilling, retract above R

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Each peck retracts to a height above R, so chips clear further from the hole.](peckAboveR.svg)

*The code is the ordinary `G83`. A setting on the machine lifts the retract between pecks.*

1. Rapid over the hole, then down to R.
2. Feed down by Q.
3. Rapid up past R by the amount in the setting.
4. Rapid down to just above the last depth.
5. Feed down a further Q. Repeat 3 to 5 until Z.
6. Rapid out.

**In KAIJU:** [Face deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/face_deep_drill_cycle_mitsubishi.md) `G83.2`, [Side deep drilling, out after each peck - Mitsubishi](../../lathe/mitsubishi/side_deep_drill_cycle_mitsubishi.md) `G83.2`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Haas | `G83` | Setting 52, G83 Retract Above R | p. 359 |
| Haas lathe | `G83` | Setting 52 | p. 347 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 359. [All manuals](../manuals.md)
