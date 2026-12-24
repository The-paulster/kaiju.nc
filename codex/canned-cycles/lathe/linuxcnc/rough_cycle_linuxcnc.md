# Roughing along Z, to a shape - LinuxCNC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md)  
**Source:** [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html), `G71`. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z up to a written shape, leaving D. The tool stops at the end of the shape. `G71.1` leaves hollows alone, and `G71.2` cuts only from the first hollow on.

| Word | Meaning |
| --- | --- |
| Q | Number of the subroutine with the shape |
| X, Z | Where the tool goes first; without them it stays where it is |
| D | Stock left on the shape |
| I | Depth of each layer |
| R | How far it pulls away |

## Why KAIJU doesn't support it

- **The shape is in a subroutine.** `Q100` means the lines between `O100 sub` and `O100 endsub`. KAIJU's cycles only read a shape from lines of the same program named by `P` and `Q`, and KAIJU doesn't read LinuxCNC's `O100 sub` blocks at all.
- **Corners are written another way.** An `A` on a line of the shape rounds its corner, and a `C` chamfers it.
- **The cycle isn't settled.** LinuxCNC's own manual calls `G71` and `G72` "somewhat fragile", so a drawing could differ from the machine.

A cycle file of your own can't draw it yet either, because it can't read the subroutine.

## What you see instead

KAIJU has no LinuxCNC preset. The lathes it does have mostly read `G71` as a cycle of their own: then KAIJU marks the line, lists the words that don't fit, and draws nothing for it. The lines of the shape are drawn once, as ordinary moves, where they stand in the program.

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
G71 Q100 D0.5 I2. R1.
G0 X100. Z100.
M2
```

## Commands by machine

| Control | Code |
| --- | --- |
| LinuxCNC | `G71`, `G71.1`, `G71.2` |
