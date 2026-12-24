# Bore, then face the bottom by hand

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool bores to depth and stops feeding. You face the bottom by hand, and the tool then rapids out.](boreAndFace.svg)

*It needs a facing head, which moves the tool sideways while it turns. The picture faces toward the center.*

1. Rapid over the hole, then down to ER.
2. Feed to Z.
3. The feed stops, the spindle keeps turning, and the screen asks `FACING COMPLETED? (Y)`.
4. Face the bottom by hand, then press Y.
5. Rapid out.

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G88`

## Known to use this style

| Control | Code | Where it's described |
| --- | --- | --- |
| NUM | `G88` | PDF p. 331 |
| NUM Flexium | `G88` | p. 231 |

Drawn by KAIJU from the description in NUM 1020/1040/1050/1060 M manual, 938821/2, PDF p. 331. [All manuals](../manuals.md)
