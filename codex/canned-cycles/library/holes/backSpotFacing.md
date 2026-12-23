# Back spot facing

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter passes down through the hole, opens when the spindle turns, faces the underside of the part, folds when the spindle reverses, and comes back up.](backSpotFacing.svg)

*For a tool whose cutting edge swings out when the spindle turns one way and folds away when it turns the other way.*

1. Rapid down to D below the point R'. The word Q is the distance from the start height to R'.
2. Feed at E through the hole to R, below the part.
3. Start the spindle (`M03`), which opens the cutter, and feed **up** to Z at F.
4. Wait for P, then feed back down to R.
5. Turn the spindle the other way (`M04`), which folds the cutter.
6. Feed up at E to R', then rapid to the start height.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G77` | `J` swaps the order of `M03` and `M04` | p. 14-63 |
| Hurco | Back Spotface | A block on the screen, not a G-code; feeds only a short way to close the cutter, then rapids | PDF p. 283 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-63. [All manuals](../manuals.md)
