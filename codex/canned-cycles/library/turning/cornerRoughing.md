# Rough out a corner

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![No written shape: just the two corners of the area. Fillets, chamfers and slopes are optional.](cornerRoughing.svg)

1. Move in by the depth of cut.
2. Feed along Z to the end of the area.
3. Pull away.
4. Rapid back and repeat until the corner is cleared, then finish if asked.

It can work along Z, as drawn, or along X.

**In KAIJU:** [Roughing up to a slope or shoulder along Z - Fagor](../../lathe/fagor/corner_rough_cycle_fagor.md) `G81`, [Roughing up to a slope or shoulder along X - Fagor](../../lathe/fagor/corner_face_cycle_fagor.md) `G82`, [Roughing up to an arc along Z - Fagor](../../lathe/fagor/arc_rough_cycle_fagor.md) `G84`, [Roughing up to an arc along X - Fagor](../../lathe/fagor/arc_face_cycle_fagor.md) `G85`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `CYCLE951` |  | Job Planning, p. 692 |
| Heidenhain | `811` | Along Z; 812 adds slopes, a radius and a groove | p. 536 |
| Heidenhain | `821` | Along X; 822 is the full form | p. 563 |
| Heidenhain CNC PILOT | `G81` | `G82` along X; one-pass forms too | p. 771 |
| Fagor 8055 lathe | `G81` | Straight or sloped line between two points; `G82` along X. `G84 G85` the same with an arc, p. 179-186 | p. 168-175 |
| FANUC MANUAL GUIDE i | `G1120` | With a simple shape | p. 488 |

Drawn by KAIJU from the description in Siemens Job Planning manual, 03/2013, p. 692. [All manuals](../manuals.md)
