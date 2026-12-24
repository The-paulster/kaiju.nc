# Flats milled while the part turns

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The part turns slowly and never stops. The end mill moves in and out in time with it, so the cut comes out flat.](flatsTurning.svg)

1. Keep the part turning slowly at the speed S. You start the end mill and place it along Z yourself.
2. The end mill moves in to J plus its radius in the middle of a flat, and out again toward the corner.
3. It does this L times on the way around, once for each flat.

With `K` (the part's diameter) instead of `L` it cuts only one flat.

It doesn't move along Z.

**Not supported in KAIJU yet, and why:** [Milling flats while the part turns - Haas](../../lathe/haas/flats_cycle_haas.md) `G77`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Haas lathe, older | `G77` | `J` center to flat, `L` how many or `K` diameter for one, `I` angle of the first, `R` tool radius, `S` part speed | p. 152 |

**Not shown as fact:** The manual gives the words, two drawings and examples, but no list of moves. The in-and-out move is worked out from them.

Drawn by KAIJU from the description in Haas SL-Series lathe operator's manual, June 2005, p. 152. [All manuals](../manuals.md)
