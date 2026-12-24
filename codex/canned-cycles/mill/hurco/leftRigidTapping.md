# Left-hand rigid tapping - Hurco ISNC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84.3`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.hurco.leftRigidTapping`  
**KAIJU support:** Recognised

![The spindle and Z are locked together, so the tap follows its thread exactly in and out.](rigidTapping.svg)

**Steps and makers:** [Rigid tapping](../../library/holes/rigidTapping.md), [Tapping, left hand](../../library/holes/leftTapping.md)  
**Source:** Hurco WinMax mill manual, 704-0116-501, PDF p. 456. [All manuals](../../library/manuals.md)

## Controller purpose

Taps a left-hand thread, with the feed locked to the spindle.

## Current KAIJU behavior

**Recognised.** The **Hurco mill, ISNC mode (WinMax)** preset binds this entry. The built-in tables leave it unbound, because
other controls don't have this code; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool ends over the hole. The cycle
stays on, and a later block with only a position is another hole, until `G80` or a motion code.
After `G99` its Z isn't known, because the R plane isn't read.

The cycle itself isn't simulated yet. Vision marks each hole with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

Two M8 left-hand threads.

```gcode
G90 G17 G21 G54
S3000 M3
G0 X10. Y10. Z5.
G98 G84.3 X10. Y10. Z-12. R5. F800.
X30.
G80
G0 Z50.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
