# Face drilling - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.faceDrilling`  
**KAIJU support:** Recognised

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Peck drilling, full retract](../../library/holes/peckDrilling.md)

## Controller purpose

Drills or pecks a hole on the end face, along Z.

## Current KAIJU behavior

**Recognised.** FANUC / ISO and DMG MORI lathe tables bind this entry to its common command,
and you can rebind or clear it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool ends over the hole: X and C at the hole and Z where it started. The cycle
stays on, and a later block with only a position is another hole, until `G80` or a motion code.

The cycle itself isn't simulated yet. Vision marks each hole with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

A 45 mm deep centre hole in 8 mm pecks (`Q8000`), starting from the initial point (`R0`).

```gcode
G18 G21 G99
G97 S1000 M3
G0 X0. Z5.
G83 X0. Z-45. R0. Q8000 P0 F0.2
G80
G0 X100. Z100.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
