# Back boring, back off first

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![After cutting upward, the tool moves back down a little before the spindle stops and the tool shifts off the wall.](backBoringBackOff.svg)

*Moving down first keeps the tip from dragging on the shoulder it just cut.*

1. Rapid over the hole, stop the spindle at its fixed angle and shift by Q.
2. Rapid down through the hole to R, below the part.
3. Shift back and start the spindle.
4. Feed up to Z and wait for P.
5. Feed back down by D.
6. Stop at the fixed angle and shift by Q.
7. Rapid up to the start height, shift back, and start the spindle.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G87` | `D` is the distance down; it always ends at the start height | p. 14-70 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-70. [All manuals](../manuals.md)
