# Mill a thread into solid metal

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool makes the hole and the thread together, on one continuous helix downward.](threadMillSolid.svg)

1. Rapid to the clearance height. Countersink first if you ask for it.
2. Arc out to the thread, moving in Z at the same time.
3. Follow one continuous helix down to the thread depth.
4. Arc back to the center.
5. Rapid up.

It only works downward, so a right-hand thread goes clockwise, as drawn.

`Q360` puts the countersink before the thread (0) or after it (1). No drilled hole is needed.

## Known to use this style

| Control | Code | Where it's described |
| --- | --- | --- |
| Heidenhain | `265` | p. 155 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 155. [All manuals](../manuals.md)
