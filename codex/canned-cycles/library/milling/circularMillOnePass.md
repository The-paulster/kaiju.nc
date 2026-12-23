# Circular milling, one pass

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![From the center the cutter arcs out to the wall, goes once around, and arcs back.](circularMillOnePass.svg)

1. Arc out from the center to the wall.
2. Go once around. `G12` is clockwise, `G13` counterclockwise.
3. Arc back to the center.

Position over the center and go to depth first. `I` is the finished radius: the control takes the cutter radius off with the offset `D`.

**In KAIJU:** [Circular pocket milling, CW - Haas](../../mill/haas/circularPocketCw.md) `G12`, [Circular pocket milling, CCW - Haas](../../mill/haas/circularPocketCcw.md) `G13`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Mitsubishi | `G12`, `G13` | `I` radius, `D` offset | p. 84 |
| Haas | `G12`, `G13` | `I` with no `K`: arc out, circle, arc back (figure F7.9) | p. 321 |
| Mach4 | `G12`, `G13` | `I` and `J` give the radius and the way out, in a straight line | PDF p. 15 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 mill manual, IB-1501277-T, p. 84. [All manuals](../manuals.md)
