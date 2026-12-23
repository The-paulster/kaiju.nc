# Slot

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter ramps down back and forth in the middle, clears the slot from the inside out, then finishes the walls.](slotStraight.svg)

1. Rapid over the end of the slot.
2. Ramp down back and forth to the first depth.
3. Clear the slot from the inside out.

Then it goes down and repeats, lifting first if the cutter is as wide as the slot. Last it finishes the walls, approaching on an arc, then the floor.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `253` | `Q218` length, `Q219` width, `Q374` angle | p. 183 |
| Siemens | `SLOT1` | One slot | Job Planning, p. 673 |
| Beckhoff | `SysMillSlot` |  | PDF p. 102 |
| FANUC MANUAL GUIDE i | `G1050` | Track groove cycles | p. 442 |
| Heidenhain, older | `210` | Ramps down back and forth, then clears and finishes | p. 197 |
| NUM Flexium | `G45` | With `EB` for the round ends; the way down isn't described | p. 289 |
| Acu-Rite | `G210` | `M` length, `W` width; ramps in | p. 184-185 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 183. [All manuals](../manuals.md)
