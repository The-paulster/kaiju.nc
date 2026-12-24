# Finishing in several passes

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The shape is followed a few times, each time closer.](finishingSteps.svg)

1. Rapid to the start of the shape.
2. Follow the shape. The first pass is already one step closer than D.
3. Rapid back, and follow it again a step closer.
4. After P passes the last one is at the distance E.

The step between passes is (D − E) / P. The tool stays at the end of the shape after the last pass.

**Not supported in KAIJU yet, and why:** [Finishing in steps - LinuxCNC](../../lathe/linuxcnc/finish_cycle_linuxcnc.md) `G70`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| LinuxCNC | `G70` | `Q` subroutine, `D` first distance, `E` last, `P` passes | web page |

Drawn by KAIJU from the description in LinuxCNC G-code reference, web page. [All manuals](../manuals.md)
