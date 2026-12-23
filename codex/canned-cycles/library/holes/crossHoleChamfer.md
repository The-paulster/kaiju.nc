# Chamfer a hole in a round part

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A ball end mill follows the edge of a hole in the side of a round bar, moving up and down with the curve so the chamfer stays even.](crossHoleChamfer.svg)

*The edge of a hole in a round bar isn't flat: it's lower on two sides. The cutter follows it.*

1. Rapid over the hole, then to R.
2. Feed into the hole by the pick feed A.
3. Move out to the edge on a half circle.
4. Go around in four quarter circles, following the edge up and down.
5. Return to the center on a half circle.

It feeds in by A again and repeats with a smaller first half circle, until the chamfer is P wide. Then it goes back at rapid to R (`G99`) or the start height (`G98`).

It needs cylindrical interpolation.

**Not supported in KAIJU yet, and why:** [Chamfering the edge of a hole in the side - Mitsubishi](../../lathe/mitsubishi/hole_chamfer_cycle_mitsubishi.md) `G185`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi lathe | `G185` | `D` hole radius, `Q` part radius, `P` chamfer width, `J` ball radius, `A` pick feed or `E` number of cuts | p. 468 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 468. [All manuals](../manuals.md)
