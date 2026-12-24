# Grind along a shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel follows a written shape, moving in a little each time, with passes that take nothing off.](grindContour.svg)

1. Rapid over the start, then down to the depth.
2. Come onto the shape: straight in, or on an arc if you program cycle 270.
3. Follow it. Move in by Q534 each time around, and add Q456 passes without moving in.

At the end come a set number of idle passes. Then the wheel leaves the shape and lifts.

You can start a stroke first with [cycle 1000](grindStroke.md).

Drawn for climb grinding.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1025` | `Q534` sideways infeed, `Q456` idle passes | p. 742 |
| NUM Flexium+ grinder | `G208` | On a shaft, along a written shape; `G209` inside | p. 76 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 742. [All manuals](../manuals.md)
