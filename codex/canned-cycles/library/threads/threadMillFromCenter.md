# Thread milling, straight in and out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The thread mill feeds straight out to the wall, waits, spirals down at the pitch, then feeds back to the center and lifts out.](threadMillFromCenter.svg)

1. Position over the center first; there is no R in this cycle.
2. Feed out to the wall. I and J give the distance and the direction.
3. Wait for Q if it's given.
4. Spiral down to Z, one pitch P per turn.
5. Feed back to the center at the bottom.
6. Rapid up out of the hole.

`D0` goes clockwise, as drawn. `D1` goes counterclockwise.

**Not supported in KAIJU yet, and why:** [Thread milling - Mitsubishi](../../lathe/mitsubishi/thread_mill_cycle_mitsubishi.md) `G187`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G187` | `P` pitch, `D` turning direction | p. 402 |
| Mitsubishi lathe | `G187` | The same words | p. 464 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 402. [All manuals](../manuals.md)
