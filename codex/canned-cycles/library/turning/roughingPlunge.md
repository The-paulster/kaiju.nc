# Roughing with a plunge into a hollow

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool dives into a hollow at its own feed, turns along the bottom, and climbs out.](roughingPlunge.svg)

*The tool's back edge must clear the slope it goes down.*

1. Move to the edge of the hollow.
2. Go down the slope by the depth of cut.
3. Feed along Z to the other side.
4. Pull away at feed, then rapid back. Repeat to the bottom, then finish.

The control can slow the feed while plunging and leaves what the tool can't reach.

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G65`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `813` | Start `Q491 Q492`, end `Q493 Q494`, slope angle `Q495`; 814 is the full form | p. 545-547 |
| Heidenhain | `823` | Along X; 824 is the full form | p. 572 |
| Siemens | `CYCLE95` | Undercuts, with the plunge feed `FF2` | Cycles, p. 309 |
| Siemens | `CYCLE95` | `_FF2` for undercuts | Job Planning, p. 706 |
| Heidenhain CNC PILOT | `G810` | With plunging turned on | p. 213 |
| NUM Flexium | `G65` | `EA` slope angle, `EF` feed going down | p. 267-271 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 545-547. [All manuals](../manuals.md)
