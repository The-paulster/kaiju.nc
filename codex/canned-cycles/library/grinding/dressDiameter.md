# Dress the wheel's diameter

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A diamond runs back and forth along the outside of the wheel.](dressDiameter.svg)

1. Move in by the dressing amount.
2. Run along the wheel.
3. Move in again and run back. The way back can also be clear of the wheel, so it cuts one way only.

After Q1019 infeeds it makes Q1020 runs without moving in.

Dressing sharpens the wheel and makes it round again.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1010` | `Q1013` amount, `Q1016` strategy, `Q1019` infeeds, `Q1020` idle runs | p. 701 |
| NUM Flexium+ grinder | `G240` | `ED1` the rim only | p. 47 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 701. [All manuals](../manuals.md)
