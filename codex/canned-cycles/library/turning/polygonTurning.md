# Polygon turning

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The part and a cutter with a few teeth turn together at a fixed ratio, so the teeth cut flat sides while the part keeps turning.](polygonTurning.svg)

1. Turn the part, then lock the cutter to it at the ratio P to Q. Both turn the same way.
2. Rapid beside the part.
3. Feed in to the size across the flats.
4. Feed along the part. Each tooth sweeps the flats as it passes.
5. Feed out, then unlock with `G50.2`.

With the cutter turning twice as fast, 2 teeth cut a square and 3 teeth cut a hexagon. The sides are very nearly flat, good enough for bolt heads.

You write the moves; the code only locks the two spindles together.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| FANUC lathe | `G51.2` | `P Q` ratio, off with `G50.2` | p. 300 |
| Mazak | `G51.2` | Off with `G50.2` | p. 20-1 |
| Mitsubishi lathe | `G114.2` | Two spindles; `G51.2` or `G251` on other setups | p. 930 |
| NUM 1020/1040/1060 | `Polygon` | Cutter with 1 to 5 teeth, about 3 times the part's diameter | p. 9 |

Drawn by KAIJU from the description in FANUC 0i-F lathe manual, B-64604EN-1/01, p. 300. [All manuals](../manuals.md)
