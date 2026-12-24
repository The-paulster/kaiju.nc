# Turning with a groove tool

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The blade plunges a little, turns sideways, plunges again, and turns back, so it cuts both ways.](grooveTurning.svg)

1. Plunge by the depth of cut.
2. Turn along Z to the other side.
3. Plunge again.
4. Turn back. Repeat to the bottom, then finish.

The tool bends a little when it turns sideways, so the controls can correct the width or back off before each plunge.

## Known to use this style

| Control | Code | Notes | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `841` | `Q507` one way or both; 842 and 840 for slopes and any shape | p. 586 |
| Heidenhain | `851` | On the face; 852 and 850 | p. 595 |
| Heidenhain CNC PILOT | `G869` |  | p. 267 |
| Siemens | `CYCLE952` | Plunge-turning | Job Planning, p. 708 |
| FANUC MANUAL GUIDE i | `G1133` | Grooving by residual or plunge turning | p. 526 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 586. [All manuals](../manuals.md)
