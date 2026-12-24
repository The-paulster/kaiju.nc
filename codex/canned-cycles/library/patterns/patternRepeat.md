# Holes in a line by repeating

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![An ordinary drilling block in incremental mode, repeated K times, steps along by the same X and Y every time.](patternRepeat.svg)

*The tool starts one step before the first hole.*

1. Step by X and Y, then drill.
2. Do the same again until K holes are made.

In `G90` the same block would drill one hole K times. `K0` stores the cycle without drilling.

## Known to use this style

| Control | Code | Repeat word | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G81` | `K` | p. 48 |
| Haas | `G81` | `L` | p. 356 |
| Mitsubishi | `G81` | `L` | p. 364 |
| Mazak | `G81` | `L` | p. 14-65 |
| Hurco | `G81` | `K` or `L` | PDF p. 439 |
| Syntec | `G81` | `K` | PDF p. 115 |
| Centroid | `G81` | `K` | PDF p. 21 |
| Mach4 | `G81` | `L` | PDF p. 35 |
| LinuxCNC | `G81` | `L` | web page |
| Siemens, ISO mode | `G81` | `K` | PDF p. 103 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 48. [All manuals](../manuals.md)
