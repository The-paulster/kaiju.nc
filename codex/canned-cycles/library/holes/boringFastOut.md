# Bore or ream, feed out at its own feed

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool feeds in at one rate and comes out at another, usually faster.](boringFastOut.svg)

*The words shown are Mazak's.*

1. Rapid over the hole, then down to R, or to D below it.
2. Feed to Z at F.
3. Wait for P if it's given.
4. Feed back up to R at the second feed rate, then go up to the start height with `G98`.

**In KAIJU:** [Face boring, out at twice the feed - Mach4](../../lathe/mach4/face_bore_cycle_mach4.md) `G85`, [Side boring, out at twice the feed - Mach4](../../lathe/mach4/side_bore_cycle_mach4.md) `G89`, [Face boring - Mazak](../../lathe/mazak/face_bore_cycle_mazak.md) `G85`, [Side boring - Mazak](../../lathe/mazak/side_bore_cycle_mazak.md) `G89`, [Face boring - Mitsubishi](../../lathe/mitsubishi/face_bore_cycle_mitsubishi.md) `G85`, [Side boring - Mitsubishi](../../lathe/mitsubishi/side_bore_cycle_mitsubishi.md) `G89`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G85`

## Known to use this style

| Control | Code | What sets the feed out | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G85` | `E`; also `D` start distance and `P` wait | p. 14-69 |
| Siemens | `CYCLE85` | `RFF` out, `FFR` in | Job Planning, p. 644 |
| Siemens | `CYCLE85` | `RFF` out, `FFR` in | Cycles, p. 70 |
| NUM Flexium | `G85` | `EF` | p. 223-224 |
| FANUC lathe | `G85` | Twice the feed, always; `G89` on the side | p. 101 |
| Heidenhain | `201` | `Q208` | p. 80 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-69. [All manuals](../manuals.md)
