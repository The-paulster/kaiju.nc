# Face milling, one direction

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Every cut goes the same way. The cutter lifts and goes back at rapid between cuts.](faceOneWay.svg)

1. Rapid beside the part and down to the first depth.
2. Feed across the face.
3. Lift, rapid back, step over, and go down again.

When the face is done, it goes down and repeats.

The controls also let you turn the pattern, or fence off sides that must not be crossed.

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `233` | `Q389` at 2 runs past the edge, at 3 stops at it | p. 213 |
| Heidenhain | `232` | `Q389` at 2 | p. 452 |
| Siemens | `CYCLE61` | Machining type: same direction | Job Planning, p. 661 |
| Siemens | `CYCLE71` | Machining type 1 or 2 | Cycles, p. 156 |
| Beckhoff | `SysMillFace` |  | PDF p. 61 |
| FANUC MANUAL GUIDE i | `G1020` |  | p. 370 |
| Hurco | Mill Face | X or Y Unidirectional | PDF p. 213-214 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 213. [All manuals](../manuals.md)
