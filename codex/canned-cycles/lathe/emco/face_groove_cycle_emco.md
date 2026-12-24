# Pecking or grooving into the face - EMCO

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_emco`  
**Cycle files:** `face_groove_cycle_emco`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** EMCO WinNC for FANUC 31i Turn, PDF p. 356. [All manuals](../../library/manuals.md)

## What the machine does

EMCO's trainer for the FANUC 31i. Pecks into the face along Z, backing off a little after each peck. With X and P it steps over and pecks again until it reaches X.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck |

Second line:

| Word | Meaning |
| --- | --- |
| X | Where the last cut is |
| Z | Depth |
| P | Step along X, as a radius, in the smallest step |
| Q | Size of every peck along Z, in the smallest step |
| R | How far it moves away at the bottom, but not in the first cut |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- P and Q count in 0.001 mm without a decimal point: Q5000 is 5 mm.
- In the first cut the tool doesn't move away from the wall at the bottom, as the manual says.
- It uses the numbers of FANUC's system C, where G74 is something else.

```gcode
G18 G95
G97 S1000 M3
G0 X40. Z2.
G76 R0.5
G76 X28. Z-10. P3000 Q5000 R0.2 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| EMCO | `G76` (WinNC for FANUC 31i, system C) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
