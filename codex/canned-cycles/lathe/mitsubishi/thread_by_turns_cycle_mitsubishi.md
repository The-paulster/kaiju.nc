# One thread, two turrets by turns - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76.2`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![Two turrets cut the same groove. One takes the odd passes, the other the even ones.](threadTwoTools.svg)

**Steps and makers:** [Two tools on one thread, by turns](../../library/threading/threadTwoTools.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 802. [All manuals](../../library/manuals.md)

## What the machine does

Two turrets cut the same thread by turns. Both programs hold the same lines, and the turrets wait for each other at the start and end. One takes the odd passes, the other the even ones.

| Word | Meaning |
| --- | --- |
| X, Z | End of the thread |
| R | Taper, as a radius |
| P | Height of the thread, as a radius |
| Q | First cut, as a radius |
| A | Angle where the thread starts |
| F | Lead |

## Why KAIJU doesn't support it

- **The line doesn't say which passes are its own.** That depends on which turret the program is for, and nothing in the program tells KAIJU.
- **It needs a line of another code.** In the usual format its settings come from a `G76 P Q R` line before it. A KAIJU cycle can only read a first line with its own code.

`G76.1`, where each turret cuts a thread of its own, is supported in the one-line format: see [Threads at once from several turrets](thread_two_tools_cycle_mitsubishi.md).

## What you see instead

Vision says that KAIJU doesn't know `G76.2` on this machine and draws the rest of the line as a plain move to its X and Z. The cycle's own moves are missing, and Chronoblade leaves out their time.

```gcode
G21 G18 G99
G97 S800 M3
G0 X30. Z5.
G76 P010060 Q50 R50
G76.2 X20.4 Z-30. P1300 Q400 A0 F2.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G76.2` |
