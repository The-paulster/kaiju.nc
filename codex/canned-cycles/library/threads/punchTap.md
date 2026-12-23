# Punch tapping

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A special tap cuts a helical groove on the way down, turns about half a turn to form the thread, and leaves along the groove.](punchTap.svg)

1. Rapid over the hole, then down to R.
2. Go down fast, turning only a little: this cuts a helical groove, one pitch per turn of `I`.
3. Wait for P, then turn backward and back up by BF, along the groove.
4. Go on turning backward, about half a turn at the thread's pitch `F`. This forms the whole thread at once.
5. In the medium and soft styles, go back down along the groove to clear the burrs. The soft style also turns back through the thread to clean it.
6. Leave along the groove, wait for P, then rapid out.

`G84.5` is for performance, `G84.6` is medium and `G84.8` is soft. `G74.5`, `G74.6` and `G74.8` are the same with the spindle the other way.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G84.5`, `G84.6`, `G84.8` | `F` tapping pitch, `I` groove pitch, `,D` is BF | p. 410 |
| Mitsubishi | `G74.5`, `G74.6`, `G74.8` | Reverse | p. 410 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 410. [All manuals](../manuals.md)
