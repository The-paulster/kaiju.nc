# Pecks that start softly each time

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill feeds into a pilot hole. Then every peck starts at a low feed and speeds up, and the last stretch of the hole has a feed of its own.](peckSoftStart.svg)

1. Rapid down to the safety clearance SC above the part.
2. Feed into the pilot hole at FP.
3. Drill the first ZS1 of the peck at the low feed FS.
4. Raise the feed over the next ZS2.
5. Drill on at the full feed F.
6. Drill the last ZD of the hole at FD.
7. Come out at FR, or at rapid if you choose that.

Between pecks the drill breaks the chip or comes out to clear it. `N` is the number of chip breaks before each clear-out. D is the depth of the first peck, and `DF` can make the later ones smaller.

The way in, the drilling and the way out each have their own spindle speed. Coolant on and off have their own words too.

The words shown are the names on the input screen. In the program they're one long list of values in brackets.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Siemens ONE | `CYCLE830` | `FS` and `ZS1` for the slow start, `ZS2` for speeding up | p. 1159-1164 |

**Close, but a variation of its own:** [Single-lip deep hole drilling](gunDrill.md) also goes into a pilot hole first, but it starts slowly only once.

**Not shown as fact:** This manual lists the words but gives no steps. The order here is put together from the words. The rapid down to SC is how Siemens `CYCLE83` starts. The moves between two pecks are left out of the picture.

Drawn by KAIJU from the description in SINUMERIK ONE NC programming manual, 07/2025, p. 1159-1164. [All manuals](../manuals.md)
