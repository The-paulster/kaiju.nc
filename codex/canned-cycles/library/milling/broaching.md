# Broaching

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle stands still. The tool is pushed down like a chisel, one thin slice after another, to cut a keyway or a slot with square corners.](broaching.svg)

1. Stop the spindle at a set angle with `M19`, then rapid to the first slice.
2. Push the tool down to Z. With K it goes in steps and backs off a little after each one.
3. Shift off the wall by D.
4. Go back up. Without D it goes up where it came down.
5. Step over by I and push down again, until X (or Y). The last slice is thinner if I doesn't divide evenly.

The spindle must not turn: the control stops with an alarm if it does. A line with another `C` or `M19` angle cuts the next slot.

**In KAIJU:** [Broaching - Haas](../../lathe/haas/broach_cycle_haas.md) `G156`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas | `G156` | `X Y` last slice, `I` slice, `K` step down, `D` shift off the wall, `C` angle | p. 388 |
| Haas lathe | `G156` | The same words; X and Y are diameters | p. 366 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 388. [All manuals](../manuals.md)
