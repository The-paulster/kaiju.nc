# Dress a shape into the wheel

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A diamond follows a written shape along the wheel's edge.](dressProfile.svg)

1. Shift the shape in by the dressing amount.
2. Follow it along the edge.
3. Return on the way you wrote into the shape's program, and repeat a little deeper, Q1019 times.

At the end it makes Q1020 runs without moving in.

The shape is written in its own program, as seen from the wheel. It must end where it starts.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1015` | `Q1023` direction of the infeed: 0 from the outside, 90 from the end | p. 706 |
| Siemens ONE | `CYCLE495` | Follows the shape, or takes the wheel down to it in straight layers | p. 1145 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 706. [All manuals](../manuals.md)
