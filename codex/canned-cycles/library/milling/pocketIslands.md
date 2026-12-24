# Any-shape pocket with islands

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter clears around the islands first, then works outward to the outline. The islands stay standing.](pocketIslands.svg)

1. Drill the starting holes first if you like (cycle 21), or ramp in.
2. Clear around the islands first.
3. Work outward to the outline, leaving the finishing allowance Q3.

Then it goes down and repeats until the full depth. Finishing the floor and the walls is a [step of its own](pocketFinishFloorWall.md).

The outline and the islands are written as separate shapes. Overlapping shapes are joined.

## Known to use this style

| Control | Code | How it's written | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `14`, `20`, `21`, `22` | Shapes in labels; one cycle for each stage | p. 278 |
| Siemens | `CYCLE63`, `CYCLE64` | Contours named with `CYCLE62`; `CYCLE64` drills the starting holes | Job Planning, p. 689 |
| Siemens | `CYCLE73` | With `CYCLE74` outline and `CYCLE75` islands | Cycles, p. 182 |
| Anilam | `G169` | Shapes in subprograms | p. 5-24 |
| NUM | `G46` |  | PDF p. 326 |
| Fagor 8055 | `G66` | `G66` pocket, `G67` roughing, `G68` finishing | PDF p. 32 |
| Beckhoff | `SysMillContourPocket` |  | PDF p. 128 |
| Acu-Rite | `G169`, `G162` | Shapes in subprograms; `G162` names up to five islands | p. 188-190 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 278. [All manuals](../manuals.md)
