# Wide groove in separate plunges

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Full-width plunges first, with ridges left between them, then the ridges are cleared.](grooveMultiPlunge.svg)

*The numbers show the order of the plunges.*

- **1 to 4:** full-width plunges, at the slower feed, with a ridge narrower than the blade left between them.
- **5 to 7:** down each ridge at the normal feed. The blade cuts evenly on both sides.

It rapids out after each plunge (not drawn). Then each finishing pass takes one wall and half of the floor. Without `Q562=1` it plunges side by side.

**In KAIJU:** [Grooving into the side - Fagor](../../lathe/fagor/groove_cycle_fagor.md) `G88`, [Grooving into the face - Fagor](../../lathe/fagor/face_groove_cycle_fagor.md) `G89`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G66`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `861` | `Q510` overlap, `Q511` feed for full cuts; 862 adds slopes and corners | p. 614-617 |
| Heidenhain | `871` | On the face | p. 625 |
| Heidenhain CNC PILOT | `G860` |  | p. 267 |
| Siemens | `CYCLE930` |  | Job Planning, p. 694 |
| Siemens | `CYCLE93` | Side by side, deepening in steps | Cycles, p. 295 |
| Fagor 8055 lathe | `G88` | Side by side, wait `K` at the bottom; `G89` on the face | p. 200-201 |
| NUM Flexium | `G66` | Side by side, wait `EF`; `EA` sloped floor | p. 272-275 |
| FANUC MANUAL GUIDE i | `G1130` | Grooving | p. 517 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 614-617. [All manuals](../manuals.md)
