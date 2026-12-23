# Thread with a single-point tool

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![On a mill, a bar with one thread tip cuts the thread in one pass, shifts off it, and rapids out.](threadChasing.svg)

*The shift is drawn larger than it really is.*

1. Rapid to the center of the hole, then down to ER. The spindle starts.
2. Feed to Z, one pitch K for each turn. This cuts the whole thread.
3. Wait for EF, or for two turns if you leave it out.
4. Stop the spindle at its fixed angle.
5. Shift off the thread by P. The machine builder sets the direction.
6. Rapid out.
7. Shift back to the center and start the spindle.

It repeats only for a thread with several starts, which `F` sets.

For a deeper cut, set the tip out further and run it again.

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G31`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| NUM | `G31` | `K` pitch, `P` shift, `EF` wait, `F` starts, `EC` angle | PDF p. 325 |
| NUM Flexium | `G31` | Same words | p. 238 |

Drawn by KAIJU from the description in NUM 1020/1040/1050/1060 M manual, 938821/2, PDF p. 325. [All manuals](../manuals.md)
