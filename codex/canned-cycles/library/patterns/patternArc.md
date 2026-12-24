# Holes on part of a circle

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Holes on an arc: the first angle, the angle between holes, and how many.](patternArc.svg)

*First set up a drilling cycle with nothing drilled yet, where the control allows it (`L0` or `K0`).*

1. Rapid to the first hole, at the angle J from +X.
2. Drill it, then rapid to the next one. Repeat for every hole.

**In KAIJU:** [Bolt hole arc - Haas](../../mill/haas/boltArc.md) `G71`, [Bolt hole arc - Mitsubishi](../../mill/mitsubishi/bolt_arc_cycle_mitsubishi.md) `G36`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G36` | `P` angle step, `K` holes | p. 432 |
| Mazak | `G36` | The same words; `G236` on lathes | p. 14-50 |
| Syntec | `G136` |  | PDF p. 158 |
| Haas | `G71` | Center is the tool's position; `K` angle step, `L` holes | p. 349 |
| Siemens | `HOLES2` | Step angle not zero | Job Planning, p. 659 |
| Fagor 8055 | `G64` | Starts at the first hole; `B` is the whole angle | PDF p. 30 |
| FANUC MANUAL GUIDE i | `G1216` |  | p. 357 |
| Heidenhain | `220` | `Q246` end angle or `Q247` step | p. 250 |
| Anilam | `G79` | `B` last angle | p. 5-10 |
| Acu-Rite | `G79` | `B` last angle | p. 154 |
| Beckhoff | `SysDrillPatternCircle` |  | PDF p. 46 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 432. [All manuals](../manuals.md)
