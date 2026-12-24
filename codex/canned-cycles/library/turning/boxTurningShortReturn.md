# Box turning, last bit back at feed

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool feeds in and out, goes back at rapid, and feeds the last bit to the start.](boxTurningShortReturn.svg)

1. Feed in to X.
2. Feed along Z.
3. Wait for L if it's given.
4. Feed out to the start X.
5. Rapid back along Z until P is left.
6. Feed the last P to the start.

Without `P` it is ordinary [box turning](boxTurning.md).

**In KAIJU:** [OD/ID turning, one pass - Centroid](../../lathe/centroid/turn_cycle_centroid.md) `G90`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Centroid lathe | `G90` | `P` length of the last feed move, `L` wait | PDF p. 22 |

Drawn by KAIJU from the description in Centroid lathe G and M codes, PDF p. 22. [All manuals](../manuals.md)
