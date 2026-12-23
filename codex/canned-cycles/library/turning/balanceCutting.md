# Balance cutting with two turrets

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Two tools cut a thin shaft from opposite sides at the same moment, so it can't bend away.](balanceCutting.svg)

1. Each turret waits until the other one is ready.
2. Both rapid to the start of the cut.
3. Both feed along the part, starting at the same moment.
4. Both leave. Every cut starts together until the mode is switched off.

It is a mode around moves you write in both programs. Only the starts are matched, so both programs need the same lengths and feeds.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi lathe | `G15` | Off with `G14` | p. 715 |
| FANUC lathe | `G68` | Off with `G69` | p. 303 |
| Mazak | Balanced cutting |  | p. 19-3 |
| Siemens Operate | `CYCLE952` | With two channels, along a written shape | p. 84 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 715. [All manuals](../manuals.md)
