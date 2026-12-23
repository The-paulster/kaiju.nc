# Facing roughing, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.facingTwoBlock`  
**KAIJU support:** Recognised

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

**Steps and makers:** [Roughing along X](../../library/turning/roughingAlongX.md)

## Controller purpose

Roughs across X against a P/Q contour, leaving finishing stock.

The entry targets the FANUC turning cycle family with conventional system-A/B words, listed in the FANUC Series 0i-D operator's manual (B-64304EN). It does not represent every FANUC G-code system or a Haas variant.

## Current KAIJU behavior

**Recognised.** FANUC / ISO lathe tables bind this entry to its common command,
and you can rebind or clear it on the machine page's **Cycles** tab. KAIJU knows the
block is a cycle, so its words are never read as a move: `U` and `W` aren't
drawn as incremental steps and the cycle's end point isn't drawn as a feed cut.
The tool stays where the block starts, which is also where the control leaves
it after the cycle.

The cycle itself isn't simulated yet. Vision marks the block with an orange
**Recognised, not simulated** marker, Chronoblade counts its time as unknown,
and Alert adds an information note. No pass expansion, finishing-stock
calculation or thread infeed is drawn. Contour blocks between `P` and `Q` are
drawn as written.

The controller format, parameter units and restrictions must be verified
against the applicable turning manual before a behaviour script is added.

## Example

`G72` faces in 2 mm Z steps (`W2.`) down to the contour that starts at `N100 G0 Z-6.`, then `G70` finishes it.

```gcode
G18 G21 G99
G97 S600 M3
G0 X82. Z2.
G72 W2. R0.5
G72 P100 Q200 U0.4 W0.1 F0.25
N100 G0 Z-6.
G1 X40. F0.1
N200 Z2.
G70 P100 Q200
G0 X100. Z100.
M30
```

Vision marks each cycle block with the orange *Recognised, not simulated* marker and draws the contour blocks as written; Chronoblade counts the cycles' time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
