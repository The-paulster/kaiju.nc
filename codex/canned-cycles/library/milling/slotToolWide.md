# Slots as wide as the cutter

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![One pass back and forth, going deeper at each end.](slotToolWide.svg)

*The way out is drawn to the left so it can be seen. It's at the same end.*

1. Rapid over the nearer end of the slot, then down to the safety distance.
2. Feed down one step.
3. Feed to the other end.
4. Go down a step there, and feed back. Repeat until the full depth.
5. Rapid out and go to the next slot.

The slots sit around a circle, as in [Slots around a circle](slotsRadial.md).

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Siemens | `LONGHOLE` |  | Cycles, p. 109-112 |
| Siemens | `LONGHOLE` | One slot only | Job Planning, p. 679 |
| Beckhoff | `SysMillLonghole` | Slots around a circle, `@P44` is how many | PDF p. 98-100 |
| Heidenhain, older | `3` | One slot; the cutter may be narrower, then a finish pass goes around it | p. 196 |

Drawn by KAIJU from the description in Siemens Cycles manual, 11/2006, p. 109-112. [All manuals](../manuals.md)
