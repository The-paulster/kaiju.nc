# Small-hole pecking, watches the load

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Pecks come back out early if the drill is overloaded, and every retract is at a feed rate.](peckSmallHole.svg)

*For drills small enough to snap. The machine measures the load and backs out before the full Q if it gets too high.*

1. Rapid over the hole, then down to R.
2. Feed down by Q.
3. Back out to R at the feed rate I.
4. Go back down at the same rate to just above the last depth.
5. Feed down again.
6. If the load is too high, back out right away, then carry on from there.
7. At Z, wait for P, feed out to R at I, then rapid up.

## Known to use this style

| Control | Code | How it's switched on | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G83` | An M code before the cycle, from parameter 5163 | p. 53 |
| Mitsubishi | `G83` | An M code from parameter 8083 turns it on; `I` is the feed in and out | p. 368-370 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 53. [All manuals](../manuals.md)
