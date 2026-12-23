# Parting off, slower near the center

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The blade cuts at full speed, then slows down for the last part so the piece drops off cleanly.](partingOff.svg)

1. Rapid to the safety distance above the part.
2. Feed in at F, with constant surface speed up to a limit.
3. From X1 use the slower feed FR and the slower speed SR down to X2, which can be a little past the center.
4. Rapid out, or stay there if asked.

It can round or chamfer the edge first, and can call for a parts catcher.

**In KAIJU:** [OD/ID peck grooving, two-block - FANUC](../../lathe/fanuc/groovingTwoBlock.md) `G75`, [Pecking a groove into the side - Mazak](../../lathe/mazak/groove_cycle_mazak.md) `G75`, [Pecking a groove into the side - Mitsubishi](../../lathe/mitsubishi/groove_cycle_mitsubishi.md) `G75`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE92` |  | Job Planning, p. 705 |
| Heidenhain CNC PILOT |  | Parting cycle with a feed reduction | p. 321 |
| FANUC lathe | `G75` | Without the slower part | p. 80 |
| Mitsubishi lathe | `G75` | Without the slower part | p. 414 |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, p. 705. [All manuals](../manuals.md)
