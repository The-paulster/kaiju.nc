# Infeed beside the center line

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tip goes a little to one side of the center line and back to it by turns.](infeedBesideCenter.svg)

The tip moves a little to one side and back to the center by turns. With `P2` the first cut is 0.7 times D and the cuts shrink. With `P4` they are equal.

The last pass goes straight down the center to the full depth.

**In KAIJU:** [Threading along Z in passes - Fagor](../../lathe/fagor/thread_cycle_fagor.md) `G86`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G76` | `P2` or `P4`, in the Series 10/11 format | p. 275-277 |
| Fagor 8055 lathe | `G86` | `H2` center and first flank side, `H4` center and last flank side | p. 190-191 |

**Not shown as fact:** only the first depth, 0.7 times D, is written in the FANUC manual. The other depths are drawn to match its figure.

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 275-277. [All manuals](../manuals.md)
