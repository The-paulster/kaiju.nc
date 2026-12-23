# Holes on a line

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Evenly spaced holes on a straight line at an angle.](patternLine.svg)

*First set up a drilling cycle with nothing drilled yet, where the control allows it (`L0` or `K0`).*

1. Rapid to the first hole at X Y.
2. Drill it, then rapid to the next one. Repeat for every hole.

**In KAIJU:** [Bolt holes along an angle - Haas](../../mill/haas/boltLine.md) `G72`, [Bolt holes along an angle - Mitsubishi](../../mill/mitsubishi/bolt_line_cycle_mitsubishi.md) `G35`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G35` | `X Y` first hole, `I` spacing, `J` angle, `K` holes | p. 431 |
| Mazak | `G35` | The same words; `G235` on lathes | p. 14-49 |
| Syntec | `G135` | The same words | PDF p. 156 |
| Haas | `G72` | First hole is the tool's position; `I` spacing, `J` angle, `L` holes | p. 349 |
| Siemens | `HOLES1` | Start, angle, distance to the first hole, spacing, count | Job Planning, p. 657 |
| Fagor 8055 | `G60` | `A` angle, `I` spacing or `X` length, `K` holes | PDF p. 26 |
| FANUC MANUAL GUIDE i | `G1211` |  | p. 352 |
| Beckhoff | `SysDrillPatternLine` |  | PDF p. 42 |
| Hurco | `Bolt` | Linear pattern in conversational mode | PDF p. 284 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 431. [All manuals](../manuals.md)
