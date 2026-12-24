# Gear shaping

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A cutter shaped like a gear strokes up and down along the teeth while both turn slowly together.](gearShaping.svg)

1. The cutter and the gear turn slowly together, like two gears in mesh.
2. The cutter strokes along the teeth and cuts.
3. It moves off in X, goes back up without touching, and moves in again.

One cut is done when the gear has turned all the way. For more cuts it moves in along X and goes around again, until the full tooth depth. At the end the gear can turn at a second speed without moving in.

It can cut teeth inside a ring or right up to a shoulder, where a hob has no room.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| NUMgear | Starter cycle | Turns the cutter by a set amount for each cut | p. 25 |
| NUMgear | Flexible cycle | `Table Speed 1` for the cut, `Table Speed 2` for the turn after it | p. 26 |

**Not shown as fact:** The manual says that X clears the cutter on the way back, but not how far it moves.

Drawn by KAIJU from the description in NUMgear Shaping manual, M00063EN-00, p. 25. [All manuals](../manuals.md)
