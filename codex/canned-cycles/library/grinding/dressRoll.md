# Dress with a turning roll

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A turning roll runs along the wheel in one of three ways.](dressRoll.svg)

It rapids to the start, then goes to the distance Q1025 at the feed Q253. `Q1024` picks how it dresses:

- 0: move in at each turning point, then run straight along.
- 1: move in while running, both ways. The last pass goes straight back without moving in.
- 2: move in while running one way, and come straight back.

After Q1019 infeeds it makes Q1020 runs without moving in, and rapids back to the start.

The amount is shared between the wheel and the roll by a wear factor.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1017` | `Q1024` picks the way, `Q1026` wear factor, `Q1019` infeeds | p. 715 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 715. [All manuals](../manuals.md)
