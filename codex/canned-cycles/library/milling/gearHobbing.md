# Gear hobbing

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The hob and the gear turn together at a fixed ratio while the hob feeds along the teeth.](gearHobbing.svg)

1. Rapid to the clearance height and tilt the hob to the angle of its thread.
2. Lock the hob and the gear together at the tooth ratio.
3. Feed along the teeth to the other face.
4. Move off, rapid back, and repeat closer in until the teeth have their full depth.

Cycle 285 describes the gear. Heidenhain's older cycle 880 does the same with the gear held in the turning spindle.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `286` | With cycle 285 | p. 464 |
| Heidenhain | `880` |  | p. 523 |
| NUMgear | Radial Axial cycle | Up to four cuts, each one closer in, then along the teeth | p. 43-44 |
| Mazak | `G114.3` | Listed as hob milling mode | p. 20-3 |
| FANUC | `G81`, `G81.4` | Only locks the hob and the gear together; you write the moves | p. 291 |
| Mitsubishi | `G114.3` | Only locks the two spindles together; you write the moves | p. 831 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 464. [All manuals](../manuals.md)
