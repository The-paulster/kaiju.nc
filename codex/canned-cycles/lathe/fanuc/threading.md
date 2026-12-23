# Threading, single pass - FANUC system A

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G92`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.threading`  
**KAIJU support:** Recognised

![A box like box turning, but the long side is a thread and the tool pulls out on a slope at the end.](threadingBox.svg)

**Steps and makers:** [One thread pass](../../library/threading/threadingBox.md), [One thread pass, taper](../../library/threading/threadingBoxTaper.md)

## Controller purpose

Runs one threading pass and returns to its start: rapid in, thread at the lead `F`, rapid out and back.

## Current KAIJU behavior

**Recognised.** The presets for lathes in **G-code system A** (FANUC, DN Solutions Lynx, Haas) bind this entry. The
built-in tables don't, because `G92` means something else in systems B and C; you can bind it on the
machine page's **Cycles** tab. A machine you added from a preset earlier keeps the codes it has.
KAIJU knows the block is a cycle, so its words are never read as a move.

Each pass ends where it started, so the tool stays at the start point. The cycle stays on, and a
later block with only a position is another pass, until a motion code such as `G0`.

The cycle itself isn't simulated yet. Vision marks each pass with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown, and
Alert adds an information note on the cycle's own block.

## Example

An M50 × 1.5 thread in three passes.

```gcode
G18 G21 G99
G97 S1000 M3
G0 X55. Z5.
G92 X49.4 Z-30. F1.5
X48.8
X48.16
G0 X100. Z100.
M30
```

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
