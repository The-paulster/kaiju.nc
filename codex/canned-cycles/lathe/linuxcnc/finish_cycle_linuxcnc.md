# Finishing in steps - LinuxCNC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G70`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![The shape is followed a few times, each time closer.](finishingSteps.svg)

**Steps and makers:** [Finishing in several passes](../../library/turning/finishingSteps.md)  
**Source:** [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html), `G70`. [All manuals](../../library/manuals.md)

## What the machine does

Follows a written shape once, or P times, each pass closer to it: the first D away, the last E away. The tool stays at the end of the shape.

| Word | Meaning |
| --- | --- |
| Q | Number of the subroutine with the shape |
| X, Z | Where the tool goes first; without them it stays where it is |
| D | Distance to the shape at the start |
| E | Distance to the shape at the end |
| P | Number of passes |

## Why KAIJU doesn't support it

- **The shape is in a subroutine.** `Q100` means the lines between `O100 sub` and `O100 endsub`. KAIJU's cycles only read a shape from lines of the same program named by `P` and `Q`, and KAIJU doesn't read LinuxCNC's `O100 sub` blocks at all.
- **Corners are written another way.** An `A` on a line of the shape rounds its corner, and a `C` chamfers it.

A cycle file of your own can't draw it yet either, because it can't read the subroutine.

## What you see instead

KAIJU has no LinuxCNC preset. The lathes it does have mostly read `G70` as a cycle of their own: then KAIJU marks the line, lists the words that don't fit, and draws nothing for it. The lines of the shape are drawn once, as ordinary moves, where they stand in the program.

```gcode
G21 G18 G7
O100 sub
G0 X20. Z2.
G1 Z-15.
X40. Z-25.
Z-40.
O100 endsub
G97 S1000 M3
G0 X60. Z5.
G95 F0.2
G70 Q100 D0.5 E0 P2
G0 X100. Z100.
M2
```

## Commands by machine

| Control | Code |
| --- | --- |
| LinuxCNC | `G70` |
