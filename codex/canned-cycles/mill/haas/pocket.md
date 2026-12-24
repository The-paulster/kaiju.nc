# Pocket milling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G150`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.pocket`  
**KAIJU support:** Recognised

![The cutter goes around the shape first, then clears the middle back and forth, and ends with a finish pass.](pocketZigzagAnyShape.svg)

**Steps and makers:** [Any-shape pocket, outline then zigzag](../../library/milling/pocketZigzagAnyShape.md)  
**Source:** Haas mill operator's manual, NGC, 2022, p. 378. [All manuals](../../library/manuals.md)

## Controller purpose

Mills a pocket whose outline is in the subprogram `P` names.

## Current KAIJU behavior

**Recognised.** The **Haas mill (NGC)** preset binds this entry. The built-in tables leave it unbound, because
other controls don't have this code; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The outline isn't drawn. The tool's X, Y and Z aren't known after it.

The cycle itself isn't simulated yet. Vision marks the block with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

A pocket 5 mm deep.

```gcode
G90 G17 G21 G54
S3000 M3
G0 X10. Y10. Z5.
G150 P1000 X10. Y10. Z-5. Q2.5 R1. J4. K0.2 G41 D1 F300.
G40 G0 X0. Y0. Z5.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
