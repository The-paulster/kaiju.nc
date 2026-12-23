# Thread milling with a countersink

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![One tool countersinks the hole first, then mills the thread.](threadMillCountersink.svg)

1. Rapid to the clearance height.
2. Go down to the depth Q358.
3. Move out by Q359 on a half circle, go once around for the countersink, and come back.
4. Go to where the thread starts.
5. Arc onto the wall and mill the thread in one full turn.
6. Arc back to the center and rapid up.

The end of the tool cuts the countersink here, so `Q356` is 0. `Q356` is the depth when the tool's shoulder makes it instead.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `263` | `Q358` and `Q359` depth and offset for the end of the tool, `Q356` depth for its shoulder | p. 145 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 145. [All manuals](../manuals.md)
