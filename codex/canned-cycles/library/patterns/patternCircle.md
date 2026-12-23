# Holes on a circle

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Holes spaced evenly on a circle around a center you give.](patternCircle.svg)

*First set up a drilling cycle with nothing drilled yet, where the control allows it (`L0` or `K0`).*

1. Rapid to the first hole, at the angle J from +X.
2. Drill it, then rapid to the next one. Repeat for every hole.

A negative number of holes goes clockwise on Mitsubishi.

**In KAIJU:** [Holes in the face with a live tool, drilled or tapped - Fagor](../../lathe/fagor/face_drill_tap_cycle_fagor.md) `G60`, [Bolt hole circle - Mitsubishi](../../mill/mitsubishi/bolt_circle_cycle_mitsubishi.md) `G34`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G34` | `X Y` center, `I` radius, `J` angle, `K` holes | p. 430 |
| Mazak | `G34.1` | The same words; `G234.1` on lathes | p. 14-48 |
| Syntec | `G134` | The same words | PDF p. 154 |
| Siemens | `HOLES2` | Center, radius, start angle, step angle, count | Job Planning, p. 659 |
| Heidenhain | `220` | `Q216 Q217` center, `Q244` diameter, `Q245` angle, `Q241` holes | p. 250 |
| FANUC MANUAL GUIDE i | `G1215` |  | p. 356 |
| Anilam | `G79` | `X Y` center, `D` diameter, `A` angle, `H` holes | p. 5-10 |
| Acu-Rite | `G79` | `X Y` center, `D` diameter, `A` angle, `H` holes | p. 154 |
| Beckhoff | `SysDrillPatternCircle` |  | PDF p. 46 |
| Hurco | `Bolt` | Bolt circle in conversational mode | PDF p. 284 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 430. [All manuals](../manuals.md)
