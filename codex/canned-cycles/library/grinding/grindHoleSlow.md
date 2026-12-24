# Grind a bore, slow stroke

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel goes around the bore quickly while moving up and down slowly, and moves out a little at the turning points.](grindHoleSlow.svg)

*The step out is drawn much larger than it is.*

1. Rapid over the bore to the clearance height, then to the start point near the wall.
2. Go to the turning point of the stroke.
3. Start the slow stroke: the wheel follows a flat helix up and down.
4. Feed onto the wall.
5. Move out by Q534 at the turning points, on small half circles, with extra turns without infeed if set.

It finishes with idle turns, leaves the wall and lifts.

Outside cylinders work the same way.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1021` | `Q534` sideways infeed, `Q1032` helix pitch, `Q1021` one or both ends | p. 728 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 728. [All manuals](../manuals.md)
