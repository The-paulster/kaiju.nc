# Finishing the shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![One pass follows the written shape at its own feeds and speeds, then returns to the start.](finishing.svg)

1. Rapid to the start of the shape.
2. Follow the shape written from line P to line Q. The feeds and speeds written there are used here.
3. Rapid back to where the cycle started.

**In KAIJU:** [Finishing - FANUC](../../lathe/fanuc/finishing.md) `G70`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G70` |  | p. 74 |
| Haas lathe | `G70` |  | p. 325 |
| Mazak | `G70` |  | p. 14-20 |
| Mitsubishi lathe | `G70` |  | p. 410 |
| Syntec lathe | `G72` | System C number | PDF p. 75 |
| Centroid lathe | `G70` |  | PDF p. 12 |
| Mach4 lathe | `G70` |  | PDF p. 36 |
| EMCO (FANUC 31i trainer) | `G72` | System C number | PDF p. 350 |
| Okuma lathe | `G87` | From a code list | code list only |
| Siemens | `CYCLE95` | Machining type set to finishing | Job Planning, p. 706 |
| Heidenhain CNC PILOT | `G890` |  | p. 213 |
| Heidenhain | `811` | Every turning cycle can also finish | p. 536 |
| FANUC MANUAL GUIDE i | `G1126` |  | p. 508 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 74. [All manuals](../manuals.md)
