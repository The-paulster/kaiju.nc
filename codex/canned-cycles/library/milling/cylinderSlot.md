# Slot wrapped around a cylinder

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![You write the middle line of the slot. The cutter does one wall, crosses over, and does the other, so the walls stay parallel.](cylinderSlot.svg)

1. Rapid over the first point and go to the first depth.
2. Mill along one wall.
3. Cross to the other wall.
4. Mill back along it. Repeat until the full depth, then true up the walls if a tolerance is set.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `28` | `Q20` slot width, `Q21` tolerance | p. 386 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 386. [All manuals](../manuals.md)
