# Slot along an arc

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A slot that follows part of a circle, one or several times around the center.](slotArc.svg)

1. Rapid over the first slot.
2. Ramp down back and forth along the arc, then clear and finish the slot.
3. Go to the next slot and repeat.

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `254` | `Q375` circle diameter, `Q376` start angle, `Q248` length as an angle, `Q377 Q378` count and step | p. 189 |
| Siemens | `SLOT2` | `AFSL` length as an angle, `INDA` step, `NUM` count | Job Planning, p. 675 |
| Beckhoff | `SysMillCircumferentialSlot` |  | PDF p. 107 |
| Heidenhain, older | `211` | One slot; ramps down back and forth | p. 199 |
| Acu-Rite | `G211` | One slot: `D` circle diameter, `E` start angle, `F` length as an angle; ramps in | p. 186-187 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 189. [All manuals](../manuals.md)
