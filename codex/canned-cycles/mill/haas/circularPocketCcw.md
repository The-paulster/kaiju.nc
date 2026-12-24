# Circular pocket milling, CCW - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G13`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.circularPocketCcw`  
**KAIJU support:** Recognised

![From the center the cutter arcs out to the wall, goes once around, and arcs back.](circularMillOnePass.svg)

**Steps and makers:** [Circular milling, one pass](../../library/milling/circularMillOnePass.md), [Circular pocket in rings](../../library/milling/circularMillRings.md), [Circular pocket, deeper each time](../../library/milling/circularMillDeeper.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 320. [All manuals](../../library/manuals.md)

## Controller purpose

Mills a circular pocket counter-clockwise around the point the tool is at, down to `Z`.

## Current KAIJU behavior

**Recognised.** The **Haas mill (NGC)** preset binds this entry. The built-in tables leave it unbound, because
other controls don't have this code; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool's Z isn't known after it; X and Y stay where they were.

The cycle itself isn't simulated yet. Vision marks the block with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

A 20 mm pocket, 5 mm deep.

```gcode
G90 G17 G21 G54
S3000 M3
G0 X0. Y0. Z5.
G13 I10. Z-5. D1 F300.
G0 Z5.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
