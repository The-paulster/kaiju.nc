# Bore, stop, wait for start, rapid out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle and the program stop at the bottom. Cycle start makes the tool rapid out.](waitBoring.svg)

*Unlike the manual form, the machine makes the way out itself. The pause is for a look, or to move the tool off the wall.*

1. Rapid over the hole, then down to R.
2. Feed to Z.
3. Wait for P, then `M05` and `M00`: the spindle and the program stop.
4. After cycle start, rapid out.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G88` |  | p. 14-71 |
| Siemens | `CYCLE88` | Waits for `DTB` first | Cycles, p. 80 |
| Siemens | `CYCLE87` | No timed wait | Cycles, p. 77 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-71. [All manuals](../manuals.md)
