# Chip break, feed back, slow finish

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill starts cutting below R, waits, backs off at a feed rate, and cuts the last pass at a slower feed.](chipBreakSlowFinish.svg)

1. Rapid over the hole, then down to K below R.
2. Feed down by Q.
3. Wait for P.
4. Feed back up by D at a fixed return speed.
5. Feed down a further Q past the last depth. Repeat 3 to 5.
6. A pass that starts within I of the bottom runs at J percent of the feed, all the way.
7. At Z, wait, then rapid out.

`D`, `K`, `I`, `J` and `P` can be left out. Without `I` or `J` the feed stays the same all the way down.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G73` | `D` comes from parameter F12 when it's left out | p. 14-59 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-59. [All manuals](../manuals.md)
