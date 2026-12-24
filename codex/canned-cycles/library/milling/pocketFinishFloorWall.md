# Finish the floor, then the walls

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The floor allowance is removed first, then the cutter arcs onto the wall and takes the side allowance.](pocketFinishFloorWall.svg)

1. Go down to the floor on an arc if there is room.
2. Clear the floor allowance from the inside out.
3. Arc onto the wall.
4. Go around the wall, in several depths if asked.
5. Arc off the wall.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `23`, `24` | Floor, then side | p. 283 |
| Siemens | `CYCLE63` | Set to finish the base or the edge | Job Planning, p. 689 |
| Anilam | `G169` | Finish stock and feed words | p. 5-24 |
| Fagor 8055 | `G68` |  | PDF p. 32 |
| Heidenhain | `273` | Floor, after adaptive clearing | p. 340 |
| Heidenhain | `274` | Walls, after adaptive clearing | p. 344 |
| FANUC MANUAL GUIDE i | `G1041` | Bottom | p. 427 |
| FANUC MANUAL GUIDE i | `G1042` | Side | p. 430 |
| Beckhoff | `SysMillContourPocket` | Set to finish | PDF p. 128 |
| Acu-Rite | `G133`, `G134` | Floor, then side, right after a pocket cycle | p. 191-192 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 283. [All manuals](../manuals.md)
