# Thread milling - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G187`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![The thread mill feeds straight out to the wall, waits, spirals down at the pitch, then feeds back to the center and lifts out.](threadMillFromCenter.svg)

**Steps and makers:** [Thread milling, straight in and out](../../library/threads/threadMillFromCenter.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 464. [All manuals](../../library/manuals.md)

## What the machine does

A thread mill feeds from the middle of the hole out to the wall, spirals down by one pitch per turn, comes back to the middle, and rapids out.

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread |
| J, K | Distance and direction to the wall |
| P | Pitch |
| D | Which way it turns: `D0` clockwise, `D1` counterclockwise |
| Q | Wait at the wall |
| F | Feed |

## Why KAIJU doesn't support it

- **The circle needs Y.** For a hole in the side the tool circles in Y and Z (`G19`). KAIJU has to know where Y is to draw that, and most lathe programs never say. Without it the spiral would become a straight line, which looks like something else.

## What you see instead

Vision says that KAIJU doesn't know `G187` on this machine and draws the rest of the line as a plain move to its X. The cycle's own moves are missing, and Chronoblade leaves out their time.

```gcode
G21 G98
G0 Z-20.
X45.
G19
G187 X25. K4. P1.5 F100 D0
G18
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G187` |
