# OD/ID turning, single pass - FANUC system A

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G90`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.turning`  
**KAIJU support:** Recognised

![One rectangle: rapid in, feed along Z, feed out, rapid back.](boxTurning.svg)

**Steps and makers:** [Box turning](../../library/turning/boxTurning.md), [Box turning, taper](../../library/turning/boxTurningTaper.md)

## Controller purpose

Runs one rectangular (or tapered) turning pass and returns to its start: rapid in, feed along Z, feed out, rapid back.

## Current KAIJU behavior

**Recognised.** The presets for lathes in **G-code system A** (FANUC, DN Solutions Lynx, Haas) bind this entry. The
built-in tables don't, because `G90` means something else in systems B and C; you can bind it on the
machine page's **Cycles** tab. A machine you added from a preset earlier keeps the codes it has.
KAIJU knows the block is a cycle, so its words are never read as a move.

Each pass ends where it started, so the tool stays at the start point. The cycle stays on, and a
later block with only a position is another pass, until a motion code such as `G0`.

The cycle itself isn't simulated yet. Vision marks each pass with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

Three passes from 62 mm down to 48 mm diameter.

```gcode
G18 G21 G99
G97 S1000 M3
G0 X62. Z2.
G90 X56. Z-40. F0.25
X52.
X48.
G0 X100. Z100.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
