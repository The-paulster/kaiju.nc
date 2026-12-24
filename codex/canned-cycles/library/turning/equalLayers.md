# Roughing in equal layers

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The control divides the depth so that every layer is the same, instead of ending with a thin one.](equalLayers.svg)

- Work out how many layers are needed so that none is deeper than MID.
- Divide the depth evenly and cut that many.

The left side shows a control that always takes the full depth of cut and ends with whatever is left.

Siemens `CYCLE950` also does this for the last two layers before a step in the shape, so neither is too thin.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE95` | `MID` is the largest allowed depth | Cycles, p. 309 |
| Siemens | `CYCLE95` |  | Job Planning, p. 706 |
| Heidenhain | `811` | `Q463` is the largest allowed depth | p. 536 |
| Siemens | `CYCLE951` | `D` largest depth; the page doesn't say equal layers | Job Planning, p. 692 |

Drawn by KAIJU from the description in Siemens Cycles manual, 11/2006, p. 309. [All manuals](../manuals.md)
