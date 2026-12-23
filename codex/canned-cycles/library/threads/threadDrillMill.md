# Drill and thread mill with one tool

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same tool drills the hole, then moves over and mills the thread on the way up.](threadDrillMill.svg)

1. Rapid to the clearance height.
2. Drill to the drilling depth, in pecks if you set them, then rapid out.
3. Countersink the edge if you ask for it.
4. Go to where the thread starts.
5. Arc onto the wall and mill the thread in one full turn.
6. Arc back to the center and rapid up.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `264` | `Q356` drilling depth, `Q201` thread depth, `Q202` peck | p. 150 |
| Siemens | `CYCLE78` | Drills, can chamfer, then mills the thread | Job Planning, p. 654 |
| Beckhoff | `SysDrillThreadMilling` | Drills in one go, rapids out for the chips, then mills the thread | PDF p. 39 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 150. [All manuals](../manuals.md)
