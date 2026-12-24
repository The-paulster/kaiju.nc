# Pecking or grooving into the side - EMCO

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G77`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_emco`  
**Cycle files:** `groove_cycle_emco`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md)  
**Source:** EMCO WinNC for FANUC 31i Turn, PDF p. 357. [All manuals](../../library/manuals.md)

## What the machine does

EMCO's trainer for the FANUC 31i. Pecks into the side along X, backing off a little after each peck. With Z and Q it steps along and pecks again until it reaches Z.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck, as a radius |

Second line:

| Word | Meaning |
| --- | --- |
| X | Depth |
| Z | Where the last cut is |
| P | Size of every peck along X, as a radius, in the smallest step |
| Q | Step along Z, in the smallest step |
| R | How far it moves away at the bottom, but not in the first cut |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- P and Q count in 0.001 mm without a decimal point: P2000 is 2 mm.
- In the first cut the tool doesn't move away from the wall at the bottom, as the manual says.
- It uses the numbers of FANUC's system C, where G75 is something else.

```gcode
G18 G95
G97 S1000 M3
G0 X42. Z-10.
G77 R0.5
G77 X30. Z-16. P4000 Q3000 R0.2 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| EMCO | `G77` (WinNC for FANUC 31i, system C) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
