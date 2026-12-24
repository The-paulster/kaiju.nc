# Back boring

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![With the spindle stopped, the bar shifts by Q and rapids down through the hole to R below the part. It shifts back, starts, and feeds up to Z, then stops, shifts by Q and leaves the way it came.](backBoring.svg)

*Cuts a larger bore from underneath, through a smaller hole.*

1. Rapid over the hole and stop the spindle at its fixed angle.
2. Shift by Q, away from the cutting tip.
3. Rapid down through the hole to R, which is **below** the part.
4. Shift back by Q and start the spindle.
5. Feed **up** to Z.
6. Wait for P, stop at the fixed angle, and shift by Q again.
7. Rapid up to the start height, shift back, and start the spindle.

It always ends at the start height; `G99` isn't used. Haas and Mitsubishi have no wait here, so there's no `P`.

**In KAIJU:** [Back boring - FANUC](../../mill/fanuc/backBoring.md) `G87`

## Known to use this style

| Control | Code | Shift | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G87` | `Q`; direction from parameter 5148 | p. 65 |
| Haas | `G77` | `Q` with Setting 27, or `I` and `J` | p. 353 |
| Mitsubishi | `G87` | `I J`, or `Q` by parameter | p. 388 |
| Hurco | `G87` | ISNC mode; `Q`, or `I` and `J` | PDF p. 454 |
| Syntec | `G87` | `Q`; direction from parameter 4020 | PDF p. 138 |
| Siemens, ISO mode | `G87` | `Q` | PDF p. 113 |
| Mach4 | `G87` | `I` and `J` | PDF p. 46 |
| Mach4 lathe | `G87.1` |  | PDF p. 57 |
| FANUC MANUAL GUIDE i | `G1006` | `Q` | p. 349 |

**Close, but a variation of its own:** Mazak `G87` backs off by `D` before it shifts, and Heidenhain cycle 204 moves back down first. LinuxCNC accepts `G87` but doesn't run it.

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 65. [All manuals](../manuals.md)
