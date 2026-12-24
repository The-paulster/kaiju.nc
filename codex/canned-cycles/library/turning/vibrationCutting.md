# Vibration cutting

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool swings forward and back in time with the spindle while it feeds. Part of every turn is air, so the chip breaks.](vibrationCutting.svg)

*On the right, the swing is drawn much larger than it is.*

1. Rapid to the start.
2. Feed along the part as usual.
3. Swing forward and back along the feed at the same time, locked to the spindle.
4. Each turn swings opposite to the turn before. Where the last cut went deeper, the tool is in air and the chip breaks.

It is a mode for the feed moves you write. The surface gets rougher, so it is meant for roughing.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi lathe | `G08.5` | `P` picks the pattern, `P0` switches it off | p. 666 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 666. [All manuals](../manuals.md)
