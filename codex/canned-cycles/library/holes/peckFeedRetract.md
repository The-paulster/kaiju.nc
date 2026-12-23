# Peck drilling, retract at a feed rate

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Each peck comes back out and goes back in at feed rates you set, not at rapid.](peckFeedRetract.svg)

*All moves inside the hole are yellow because none of them is at rapid.*

1. Rapid to the clearance height Q200.
2. Feed down by the first peck, Q202.
3. Retract at the feed rate Q208.
4. Go back down at the feed rate Q373.
5. Feed down by the next peck. Repeat until Q201.
6. Retract at Q208.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `205` | `Q208` out, `Q373` back in | p. 95 |
| Heidenhain | `203` | `Q208` out | p. 86 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 95. [All manuals](../manuals.md)
