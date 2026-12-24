# Chip break by waiting

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The drill never backs off. It stops feeding for a moment to break the chip, then carries on.](chipBreakDwell.svg)

1. From the start height, feed down 1.27 mm (0.050 in), then stop feeding for two spindle turns.
2. Feed down another 1.27 mm and stop again. Repeat until the full depth.
3. Rapid back up to the start height.

The steps are drawn much larger than they really are.

**In KAIJU:** [Step drilling with a wait after every peck, special format - Mitsubishi](../../lathe/mitsubishi/face_step_drill_cycle_mitsubishi.md) `G83.1`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G87`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Hurco | `G87` | BNC mode | PDF p. 453 |
| NUM Flexium | `G87` | Without `EP`; waits `EF` at each depth, and `P` and `Q` set the depths | p. 227-229 |
| NUM | `G87` | The same words as the Flexium | PDF p. 331 |

Drawn by KAIJU from the description in Hurco WinMax mill manual, 704-0116-501, PDF p. 453. [All manuals](../manuals.md)
