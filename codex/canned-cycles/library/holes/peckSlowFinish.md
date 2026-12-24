# Peck drilling, full retract, slow finish

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Full retract pecks that start cutting below R and slow down for the last pass.](peckSlowFinish.svg)

1. Rapid over the hole, then down to K below R.
2. Feed down by Q.
3. Rapid back up to K below R.
4. Rapid down to D above the last depth.
5. Feed down a further Q. Repeat 3 to 5.
6. A pass that starts within I of the bottom runs at J percent of the feed, all the way.
7. Rapid out to R (`G99`) or the start height (`G98`).

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G83` | `D` comes from parameter F13 when it's left out | p. 14-67 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-67. [All manuals](../manuals.md)
