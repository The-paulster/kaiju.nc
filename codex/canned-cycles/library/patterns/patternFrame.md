# Holes around a frame

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Only the outside holes of a grid, worked around the edge.](patternFrame.svg)

1. Rapid to the first corner.
2. Drill along each side in turn, going once around.

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE801` | Machining type set to frame | Job Planning, p. 658 |
| Fagor 8055 | `G61` | Can also be slanted, with `A` and `B` | PDF p. 27 |
| Anilam | `G179` | `W1` drills only the edge | p. 5-11 |
| Acu-Rite | `G179` | `W` set to Square | p. 155 |
| FANUC MANUAL GUIDE i | `G1214` |  | p. 355 |
| Beckhoff | `SysDrillPatternFrame` |  | PDF p. 52 |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, PDF p. 658, with the order of the holes from the Fagor 8055 M examples manual, PDF p. 27. [All manuals](../manuals.md)
