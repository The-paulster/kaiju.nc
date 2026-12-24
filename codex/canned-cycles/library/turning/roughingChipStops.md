# Roughing with chip-break stops

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Along each layer the feed stops every so often to break the chip.](roughingChipStops.svg)

1. Move in by the depth of cut.
2. Feed along Z by DAM.
3. Stop and wait for DT, then go on.
4. Pull away and rapid back at the end of the layer.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE95` | `DAM` length, `DT` wait | Cycles, p. 319 |
| Siemens | `CYCLE95` | `_DAM`, `_DT` | Job Planning, p. 706 |

Drawn by KAIJU from the description in Siemens Cycles manual, 11/2006, p. 319. [All manuals](../manuals.md)
