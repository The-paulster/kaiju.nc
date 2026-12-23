# Face milling, outside in

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes around the face from the outside to the middle.](faceSpiral.svg)

1. Rapid beside the part and down to the first depth.
2. Go around the face, moving in by one step each time.

When the middle is done, it goes down and repeats.

The controls also let you turn the pattern, or fence off sides that must not be crossed.

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `233` | `Q389` at 4 | p. 213 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 213. [All manuals](../manuals.md)
