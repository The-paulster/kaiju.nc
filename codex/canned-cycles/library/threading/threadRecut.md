# Recut an old thread

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The control is told where the old groove is, so the new passes land in it.](threadRecut.svg)

1. Set the tool into the old groove by hand, with the spindle still. K is the Z where it sits.
2. Read the angle of the spindle there: that is W.
3. The control turns the start of the thread so that the groove passes K at the angle W. Then it moves in to the first depth.
4. Feed along the old groove.
5. Pull out, rapid back, and repeat until the full depth.

It is used after a part was taken out of the chuck, or to repair a worn or welded thread.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Fagor 8055 lathe | `G86` | `K` place, `W` angle; `U1` cuts only a part of the thread and slopes in and out | p. 187 |
| NUM Flexium | `G38+` | `J` place, `EC` angle; the cycle `G33` takes them as `EZ` or `EX` and `EC` | p. 253 |

Drawn by KAIJU from the description in Fagor 8055 T programming manual, soft V01.3x, p. 187. [All manuals](../manuals.md)
