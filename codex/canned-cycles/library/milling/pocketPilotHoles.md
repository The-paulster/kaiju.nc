# Pilot holes for a pocket

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Holes are drilled where the pocket cutter will go down, so it doesn't need to cut with its center.](pocketPilotHoles.svg)

1. Rapid over the first place where the cutter will go down.
2. Drill in pecks to the depth, less the allowance for the floor.
3. Rapid to the next place and repeat.

Then change to the end mill. The pocket cycle goes down in these holes.

The control picks the places from the shape and the size of the pocket cutter.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `21` | `Q13` is the pocket cutter | p. 276 |
| Siemens | `CYCLE64` |  | Job Planning, p. 688 |
| Beckhoff | `SysMillContourPreDrilling` |  | PDF p. 150 |
| NUM | `G46` | `NU10` with `G81`, `G83` or `G87` | PDF p. 327 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 276. [All manuals](../manuals.md)
