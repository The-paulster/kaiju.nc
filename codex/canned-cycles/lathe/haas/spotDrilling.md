# Spot drilling - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G82`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.haas.spotDrilling`  
**KAIJU support:** Recognised

![The drill feeds to Z, waits there for P, then rapids out.](drillDwell.svg)

**Steps and makers:** [Drill, wait at the bottom](../../library/holes/drillDwell.md)

## Controller purpose

Spots a hole along Z and dwells at the bottom.

## Current KAIJU behavior

**Recognised.** The **Haas lathe (NGC)** preset binds this entry. Other lathe tables leave it unbound, because
the code means something else on other controls; you can bind it on the machine page's **Cycles** tab.
KAIJU knows the block is a cycle, so its words are never read as a move.

The tool ends over the hole: X and C at the hole and Z where it started. The cycle
stays on, and a later block with only a position is another hole, until `G80` or a motion code.

The cycle itself isn't simulated yet. Vision marks each hole with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

A 3 mm deep centre spot.

```gcode
G18 G21 G99
G97 S1000 M3
G0 X0. Z5.
G82 X0. Z-3. R2. P0.3 F0.1
G80
G0 X100. Z100.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
