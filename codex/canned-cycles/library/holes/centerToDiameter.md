# Center drill to a diameter

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![You give the diameter the cone should have at the top, and the control works out the depth.](centerToDiameter.svg)

1. Rapid to the clearance height Q200.
2. Feed down until the cone is Q344 wide at the top, or to the depth Q201 if you choose that.
3. Wait for the time in Q211.
4. Rapid out.

Center to depth or to diameter: `Q343` picks which. The tool's point angle must be in the tool table for the diameter form.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `240` | `Q344` is the diameter, written as a negative number | p. 117 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 117. [All manuals](../manuals.md)
