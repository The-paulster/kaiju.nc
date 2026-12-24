# Dress by plunging a roll

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A turning roll as wide as the wheel, or with its shape, goes straight in, waits, and backs out.](dressRollPlunge.svg)

*The moves are drawn beside the wheel so you can see them.*

1. Rapid to the start, with the roll centered on the wheel's edge.
2. Go to the distance Q1025 at the feed Q253.
3. Feed into the wheel at Q1018 by the dressing amount Q1013.
4. Wait for the number of turns in Q211.
5. Back out at the feed Q253 to the distance Q1025.
6. Rapid to the start.

A wider wheel is dressed in several plunges side by side with `Q1027=1`. `Q510` sets the overlap.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1018` |  | p. 722 |
| Siemens 802D sl grinder | `CYCLE430` | `X_AB` amount, `N_AUSROLL` turns at the end, `N_ABR` strokes | p. 205 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 722. [All manuals](../manuals.md)
