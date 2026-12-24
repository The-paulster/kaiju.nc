# Chamfering the edge of a hole in the side - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G185`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![A ball end mill follows the edge of a hole in the side of a round bar, moving up and down with the curve so the chamfer stays even.](crossHoleChamfer.svg)

**Steps and makers:** [Chamfer a hole in a round part](../../library/holes/crossHoleChamfer.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 468. [All manuals](../../library/manuals.md)

## What the machine does

A ball end mill goes around the edge of a hole in the side of a round part. The edge is lower on two sides, so X moves up and down with it, and the chamfer keeps the same width all around.

| Word | Meaning |
| --- | --- |
| Z, C | Place of the hole |
| R | How far down rapid goes, as a radius from the start |
| D | Radius of the hole |
| Q | Radius of the part |
| P | Width of the chamfer |
| J | Radius of the ball end mill |
| A | How much deeper each time around |
| E | Number of times around, instead of A |
| K | How often the cycle repeats |
| F | Feed |

## Why KAIJU doesn't support it

- **Its path wraps around the part.** It's a circle on a round surface, made by turning C (or moving Y) together with Z, while X follows the curve. The arcs in a KAIJU cycle are flat.
- **How deep it goes has to be worked out** from the hole, the part, the ball and the chamfer together, and KAIJU doesn't have that calculation.

## What you see instead

Vision says that KAIJU doesn't know `G185` on this machine and draws the rest of the line as a plain move to its Z and C. The cycle's own moves are missing, and Chronoblade leaves out their time.

```gcode
G21 G18 G98
G0 X50. Z5. C0
G185 Z-20. C0 R-3. D5. Q20. P1. J3. A0.5 F100
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G185` |
