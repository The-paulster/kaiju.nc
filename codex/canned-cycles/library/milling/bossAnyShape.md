# Boss of any shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Everything around a written shape is cleared, from the outside in, and the shape is left standing.](bossAnyShape.svg)

1. Rapid beside the raw block and down to the first depth.
2. Feed up to the block from outside.
3. Go around, parallel to the shape of the boss.
4. Step in by DXY and go around again until the boss is reached, with the finishing allowance left on.

Repeat deeper until the full depth. Then finish the floor and the side.

The raw block and the boss are both written shapes. The cutter lifts where there's nothing left to cut.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE63` | Set to machine a spigot | Job Planning, p. 689 |
| Beckhoff | `SysMillContourSpigot` |  | PDF p. 134 |
| FANUC MANUAL GUIDE i | `G1080` | "Emboss" cycles, with `G1081` to `G1083` to finish and chamfer | p. 410 |
| NUM | `G46` | Facing contour with walls | PDF p. 327 |
| Heidenhain | `272` | With the boss written as an island | p. 325 |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, p. 689. [All manuals](../manuals.md)
