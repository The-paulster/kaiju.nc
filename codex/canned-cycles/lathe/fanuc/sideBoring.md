# Side boring - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G89`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.sideBoring`  
**KAIJU support:** Recognised

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Bore, wait, feed out](../../library/holes/dwellBoring.md)

## Controller purpose

Bores a cross hole with a live tool, along X, and feeds back out.

## Current KAIJU behavior

**Recognised.** FANUC / ISO and DMG MORI lathe tables bind this entry to its common command,
and you can rebind or clear it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool ends over the hole: Z and C at the hole and X where it started. The cycle
stays on, and a later block with only a position is another hole, until `G80` or a motion code.

The cycle itself isn't simulated yet. Vision marks each hole with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

One cross hole at `Z-15.`.

```gcode
G18 G21 G99
G97 S1000 M3
G0 X55. Z5.
G89 Z-15. C0. X30. R0. F0.1
G80
G0 X100. Z100.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
