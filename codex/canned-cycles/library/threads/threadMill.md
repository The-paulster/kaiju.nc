# Thread milling

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The thread mill arcs onto the wall while moving in Z, goes around on a helix, and arcs back to the center.](threadMill.svg)

1. Rapid over the center, then go down at the feed Q253 to where the thread starts.
2. Arc onto the thread from the center, moving in Z at the same time.
3. Go around: once with a full-length cutter, several times with a short one, or all the way with a single tooth.
4. Arc back to the center, then rapid up.

Drawn for climb milling, right hand.

Cutting direction, the hand of the thread and climb or conventional milling decide whether the tool works upward or downward.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `262` | `Q355` 0 is one turn, 1 is all the way, more than 1 is several turns, each moved over | p. 141 |
| Fagor 8055 | `G211` | `B` pitch, `K` thread depth. `C0` one turn, `C1` all the way, `Cn` in steps | p. 195 |
| Siemens | `CYCLE90` | One continuous helix | Cycles, p. 102 |
| Siemens | `CYCLE70` | `_NT` teeth on the cutter | Job Planning, p. 681 |
| Anilam | `G181` | `C` thread depth. Inside or outside, up or down | p. 5-40 |
| Acu-Rite | `G181` | `C` thread depth. Inside or outside, up or down | p. 162 |
| Beckhoff | `SysMillThread` | Tool types 1, 2 and 3 | PDF p. 120 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 141. [All manuals](../manuals.md)
