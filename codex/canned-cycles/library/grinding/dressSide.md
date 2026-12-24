# Dress the side of a wheel

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A diamond runs along the wheel's side, always the same way, and goes back clear of it.](dressSide.svg)

1. Move in by the dressing amount Q1013.
2. Run along the side at the feed Q1018, in one direction.
3. Lift off, go back clear of the wheel, and repeat Q1019 times. Then make Q1020 runs without moving in.

`Q1016` picks the direction: toward the wheel's edge or away from it.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain TNC7 | `1011` | `Q1013` amount, `Q1016` direction, `Q1019` infeeds, `Q1020` runs without infeed | p. 652 |
| NUM Flexium+ grinder | `G240` | `ED2` left side, `ED4` right side, `ED6` both | p. 47 |

Drawn by KAIJU from the description in Heidenhain TNC7 machining cycles manual, 09/2024, p. 652. [All manuals](../manuals.md)
