# Slot in circles

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter goes around in small circles while moving along the slot, so it never cuts at full width.](slotTrochoidal.svg)

1. Ramp down back and forth to the first depth. On an open slot, start outside.
2. Cut in circles, moving on by Q436 each time around.

At the end it lifts, goes back to the start, and repeats at the next depth. Then it finishes the walls.

Drawn for climb milling.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `275` | `Q436` move per circle; the slot can follow any path | p. 297 |
| Siemens | `CYCLE899` | Set to vortex milling | Job Planning, p. 677 |
| Beckhoff | `SysMillOpenSlot` | Set to vortex milling | PDF p. 114 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 297. [All manuals](../manuals.md)
