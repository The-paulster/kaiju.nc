# Roughing parallel to the shape

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Every pass follows the shape, but only cuts where there is still metal.](contourParallel.svg)

1. Move in by the depth of cut.
2. Follow the shape at that distance until there's no metal left.
3. Feed out to the start X, then rapid back.
4. Repeat closer in. The last pass leaves the finishing stock.

Good for castings and for long, shallow shapes, where layers along Z would be very short.

**Not supported in KAIJU yet, and why:** [Roughing by repeating the shape - Fagor](../../lathe/fagor/repeat_shape_cycle_fagor.md) `G66`

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `815` |  | p. 559 |
| Heidenhain CNC PILOT | `G830` | `G835` cuts both ways | p. 213 |
| Siemens | `CYCLE952` | Machining set to parallel to contour | Job Planning, p. 708 |
| Fagor 8055 lathe | `G66` | `I` stock, `C` depth; with the shape of the raw part written too, it cuts only between the two | p. 148-152 |
| FANUC lathe | `G73` | Repeats the whole shape, without skipping air | p. 70 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 559. [All manuals](../manuals.md)
