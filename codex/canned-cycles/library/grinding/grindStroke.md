# Up-and-down stroke on top of other moves

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The wheel keeps moving up and down by itself while the program moves it along the part.](grindStroke.svg)

1. The wheel moves up and down by itself, over the length Q1000 at the feed Q1001.
2. The program moves it along the contour as usual.

Cycle 1000 sets the stroke and starts it, and cycle 1002 stops it. It wears the wheel evenly over its whole width.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `1000` | 1001 starts it again and 1002 stops it | p. 694 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 694. [All manuals](../manuals.md)
