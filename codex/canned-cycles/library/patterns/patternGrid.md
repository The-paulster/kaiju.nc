# Holes in a grid

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Rows and columns of holes, worked back and forth.](patternGrid.svg)

*First set up a drilling cycle with nothing drilled yet, where the control allows it (`L0` or `K0`).*

1. Rapid to the first hole at X Y.
2. Drill along the row, go up one row, and come back the other way.

**In KAIJU:** [Holes in a grid - Mitsubishi](../../mill/mitsubishi/grid_cycle_mitsubishi.md) `G37.1`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G37.1` | `I P` spacing and count in X, `J K` in Y | p. 433 |
| Mazak | `G37.1` | The same words; `G237.1` on lathes | p. 14-51 |
| Syntec | `G137.1` | Listed as `G137.1`, with the same words | PDF p. 160 |
| Siemens | `CYCLE801` | Spacing and count each way | Job Planning, p. 658 |
| Heidenhain | `221` | `Q237 Q238` spacing, `Q242 Q243` counts, `Q224` turns the grid | p. 253 |
| Anilam | `G179` | `U V` spacing, `B E` counts, `C` turns the grid | p. 5-11 |
| Acu-Rite | `G179` | `U V` spacing, `B E` counts, `C` turns the grid | p. 155 |
| Fagor 8055 | `G62` | `X I K` one way, `Y J D` the other | PDF p. 28 |
| FANUC MANUAL GUIDE i | `G1213` |  | p. 354 |
| Beckhoff | `SysDrillPatternGrid` |  | PDF p. 49 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 433. [All manuals](../manuals.md)
