# Single-lip deep hole drilling

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The gun drill enters a pilot hole slowly with the spindle barely turning, speeds up, drills the full depth in one go and comes out slowly.](gunDrill.svg)

1. Rapid to the clearance height Q200.
2. Feed into the pilot hole at Q253, turning at the slow speed Q426 and Q427.
3. Switch on the coolant and the drilling speed.
4. Feed to the full depth. Pecks, and a slower feed after the depth Q435, are optional.
5. Switch the coolant off, return to the slow speed and retract at Q208.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `241` | `Q379` is where drilling starts | p. 107 |

**Close, but a variation of its own:** Siemens `CYCLE830` also goes into a pilot hole first, but it starts every peck softly: [Pecks that start softly each time](peckSoftStart.md).

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 107. [All manuals](../manuals.md)
