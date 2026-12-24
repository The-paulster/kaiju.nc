# Thread milling on a stud

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The thread mill comes in from outside on a helix, goes around the stud, and leaves on an arc.](threadMillOutside.svg)

1. Rapid beside the stud, then go down at the feed Q253 to where the thread starts.
2. Come in to the thread on an arc, moving in Z at the same time.
3. Go around the stud: once with a full-length cutter, several times with a short one, or all the way with a single tooth.
4. Leave on an arc, then rapid up.

Drawn for climb milling, right hand: it works downward.

It can also chamfer the end of the stud first (Q358 and Q359).

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `267` | `Q239` pitch: plus is right hand, minus is left | p. 159 |
| Fagor 8055 | `G212` | `B` pitch, `K` thread depth. `C0` one turn, `C1` all the way, `Cn` in steps | p. 198 |
| Siemens | `CYCLE90` | Outside thread by its type word | Cycles, p. 102 |
| Siemens | `CYCLE70` | Outside thread by its type word | Job Planning, p. 681 |
| Anilam | `G181` | Minus `C` cuts an outside thread | p. 5-40 |
| Acu-Rite | `G181` | Minus `C` cuts an outside thread | p. 162 |
| Beckhoff | `SysMillThread` |  | PDF p. 120 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 159. [All manuals](../manuals.md)
