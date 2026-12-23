# Clean out what a bigger cutter left

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A smaller cutter goes only to the corners and narrow places the first cutter couldn't reach.](pocketRestMaterial.svg)

1. Rapid over the first leftover place and go down.
2. Clear it.
3. Lift, rapid to the next place and repeat.

The control works out the leftovers from the size of the first cutter.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `22` | `Q18` is the first cutter | p. 278 |
| Heidenhain | `272` | `Q438` is the first cutter | p. 325 |
| Siemens | `CYCLE63` | Set to machine the residual material | Job Planning, p. 689 |
| Beckhoff | `SysMillContourResidual` | `@P36` first cutter radius | PDF p. 144 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 278. [All manuals](../manuals.md)
