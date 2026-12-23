# Face milling, back and forth

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter crosses the face, steps over beside the part, and comes back cutting.](faceZigzag.svg)

1. Rapid beside the part and down to the first depth.
2. Feed across the face.
3. Step over beside the part, or just at its edge, and feed back.

When the face is done, it goes down and repeats.

The controls also let you turn the pattern, or fence off sides that must not be crossed.

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `233` | `Q389` at 0 steps over outside, at 1 at the edge | p. 213 |
| Heidenhain | `232` | `Q389` at 0 or 1 | p. 452 |
| Siemens | `CYCLE61` | Machining type: alternating | Job Planning, p. 661 |
| Siemens | `CYCLE71` | Machining type 3 or 4 | Cycles, p. 156 |
| Anilam | `G170` | Straight steps along X or Y | p. 5-32 |
| Beckhoff | `SysMillFace` |  | PDF p. 61 |
| FANUC MANUAL GUIDE i | `G1020` |  | p. 370 |
| Heidenhain, older | `230` | Always; `Q240` is the number of cuts | p. 229 |
| Hurco | Mill Face | X or Y Bidirectional | PDF p. 213-214 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 213. [All manuals](../manuals.md)
