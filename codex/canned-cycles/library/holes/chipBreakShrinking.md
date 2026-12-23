# Chip break, each peck smaller

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Chip-break pecks that get smaller by J each time, but never smaller than K.](chipBreakShrinking.svg)

1. Rapid over the hole, then down to R.
2. Feed down by I, the first peck.
3. Rapid back by d to break the chip.
4. Feed down by the last peck less J. Once that would be smaller than K, every peck is K.
5. At Z, rapid out.

**In KAIJU:** [High-speed peck drilling - Haas](../../mill/haas/chip_break_cycle_haas.md) `G73`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G87`

## Known to use this style

| Control | Code | How the peck shrinks | Where it's described |
| --- | --- | --- | --- |
| Haas | `G73` | `I` first, `J` less each time, `K` smallest | p. 350 |
| Siemens | `CYCLE83` | Set to chip break, with `_DAM`; feeds back, not rapid | Job Planning, p. 645 |
| Siemens | `CYCLE83` | Set to chip break, with `DAM`; feeds back, not rapid | Cycles, p. 52-53 |
| NUM Flexium | `G87` | `P` first, `Q` last, getting smaller in between; `EP` backs off | p. 227-229 |

Drawn by KAIJU from the description in Haas mill operator's manual, NGC, 2022, p. 350. [All manuals](../manuals.md)
