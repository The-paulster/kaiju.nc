# Surface between four corners

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Four points at different heights give a twisted surface. The cutter covers it with straight lines, each a little different from the last.](ruledSurface.svg)

1. Go straight to point 1, all three axes together.
2. Feed to point 2.
3. Rapid up by the cutter's diameter.
4. Rapid back over point 1, then down to where it was.
5. Move toward point 4 to the next line and cut it. Repeat until the last line, from point 4 to point 3.

Q240 sets how many lines. The order of the points decides which way it cuts, and you choose which corner is point 1.

At the end the cutter is above the highest point.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain, older | `231` | Three words for each point, `Q240` number of lines. Newer Heidenhain controls leave this cycle out | p. 231 |

Drawn by KAIJU from the description in Heidenhain TNC 320 cycles manual, 12/2011, p. 231. [All manuals](../manuals.md)
