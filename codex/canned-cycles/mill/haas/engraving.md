# Text engraving - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G47`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.engraving`  
**KAIJU support:** Recognised

![Each stroke of each letter is cut in one go, with a lift between strokes.](engraveLine.svg)

**Steps and makers:** [Engrave text in a line](../../library/milling/engraveLine.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 332. [All manuals](../../library/manuals.md)

## Controller purpose

Engraves the text in the block's comment, or a serial number.

## Current KAIJU behavior

**Recognised.** The **Haas mill (NGC)** preset binds this entry. The built-in tables leave it unbound, because
other controls don't have this code; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool's X, Y and Z aren't known after it.

The cycle itself isn't simulated yet. Vision marks the block with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

Text 0.2 mm deep.

```gcode
G90 G17 G21 G54
S3000 M3
G0 X0. Y0. Z5.
G47 P0 X10. Y10. I0. J5. R1. Z-0.2 F200. (KAIJU)
G0 X0. Y0. Z5.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
