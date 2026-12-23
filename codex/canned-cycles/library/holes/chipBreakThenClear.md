# Chip break, with a full retract now and then

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Several chip-break pecks, then one full retract to clear the hole, and so on.](chipBreakThenClear.svg)

1. Rapid over the hole, then down to R.
2. Feed down in pecks of Q, backing off a little after each one.
3. After a total depth of K, rapid all the way up to R.
4. Rapid back down to just above the last depth.
5. Carry on with small pecks. Repeat until Z.
6. Rapid out.

**In KAIJU:** [High-speed peck drilling - Haas](../../mill/haas/chip_break_cycle_haas.md) `G73`

## Known to use this style

| Control | Code | When it goes all the way up | Where it's described |
| --- | --- | --- | --- |
| Haas | `G73` | `K` and `Q` together: after every K of depth | p. 350 |
| Anilam | `G87` | `U` is the depth between full retracts | p. 5-7 |
| Acu-Rite | `G87` | `U` is the depth between full retracts; the pecks also shrink by `J`, down to `K` | p. 152 |
| Fagor 8055 | `G69` | After every `J` pecks; the pecks can shrink by the factor `R`, down to `L` | p. 153-155 |
| Heidenhain | `203` | `Q213` chip breaks, then out | p. 86 |
| Heidenhain | `205` | `Q257` is the depth of each chip break | p. 95 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 350. [All manuals](../manuals.md)
