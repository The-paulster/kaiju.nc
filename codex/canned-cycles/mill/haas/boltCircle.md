# Bolt hole circle - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G70`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.haas.boltCircle`  
**KAIJU support:** Recognised

## Controller purpose

Repeats the drilling cycle that is on at `L` holes around a circle.

## Current KAIJU behavior

**Recognised.** The **Haas mill (NGC)** preset binds this entry. The built-in tables leave it unbound, because
other controls don't have this code; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The holes aren't drawn. The tool's X and Y aren't known after it.

The cycle itself isn't simulated yet. Vision marks the block with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

Six holes on a 40 mm circle.

```gcode
G90 G17 G21 G54
S3000 M3
G0 X0. Y0. Z5.
G81 G98 Z-10. R2. F200. L0
G70 I20. J0. L6
G80
G0 X0. Y0. Z50.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
