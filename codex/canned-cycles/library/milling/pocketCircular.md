# Circular pocket, inside out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes down in the middle, works outward, leaves some for finishing, then finishes the wall and the floor.](pocketCircular.svg)

1. Rapid over the center and go down to the first depth.
2. Work outward to the finishing allowance.
3. Move off the wall, lift, and return to the center.
4. Go down again and repeat until the full depth.
5. Finish the wall, approaching it on an arc, then the floor from the inside out.

See [ways into the metal](pocketEntry.md) for step 1.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `252` | `Q223` diameter, `Q370` overlap, `Q368 Q369` finishing | p. 176 |
| Siemens | `POCKET4` | `_PRAD` radius, `_MID` depth step, `_MIDA` width step | Job Planning, p. 665 |
| Anilam | `G77` | `D` diameter; ramps out to the wall first, then clears inward | p. 5-21 |
| Fagor 8055 | `G88` |  | PDF p. 20 |
| Beckhoff | `SysMillCircularPocket` |  | PDF p. 88 |
| FANUC MANUAL GUIDE i | `G1040` | Type of pocket | p. 422 |
| Okuma | `G336` | Meaning from a code list | code list only |
| NUM Flexium | `G45` | `EB` on its own is the radius, `P Q` depth and width step | p. 289-291 |
| Acu-Rite | `G77` | `D` diameter, `A` width step, `B` depth step; the manual gives the words, not the order of moves | p. 174-175 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 176. [All manuals](../manuals.md)
