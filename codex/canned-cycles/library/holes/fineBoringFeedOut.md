# Fine boring, retract at a feed rate

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![As fine boring, but the tool comes out at its own feed rate instead of rapid.](fineBoringFeedOut.svg)

1. Rapid to the clearance height Q200.
2. Feed to the depth Q201.
3. Wait for Q211 and stop the spindle at the angle Q336.
4. Move off the wall by Q357, in the direction Q214.
5. Retract to the clearance height at the feed rate Q208.
6. Move back to the center, restore the spindle, and rapid up if a second clearance is set.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `202` | `Q214` direction, `Q357` distance, `Q208` feed out | p. 82 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 82. [All manuals](../manuals.md)
