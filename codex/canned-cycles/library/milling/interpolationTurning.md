# Turning on a milling machine

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The cutter circles the center while the spindle keeps its edge pointed at it, so a lathe tool can turn the part.](interpolationTurning.svg)

The control stops the spindle and points the cutting edge at the center. Then the cutter moves around the center, and the spindle turns with the move, so the edge always faces the middle.

It follows the turned shape in small steps, or with cycle 292. At the end the coupling is switched off.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `291` | Couples the spindle; you write the moves | p. 428 |
| Heidenhain | `292` | Turns or mills a whole shape around the center | p. 435 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 428. [All manuals](../manuals.md)
