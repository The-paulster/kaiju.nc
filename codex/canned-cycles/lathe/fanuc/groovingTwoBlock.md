# OD/ID peck grooving, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.groovingTwoBlock`  
**KAIJU support:** Recognised

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md), [Parting off, slower near the center](../../library/turning/partingOff.md)

## Controller purpose

Pecks along X; Z stepping can produce multiple radial grooves.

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

A single groove at `Z-20.` to `X30.`, pecking 2 mm at a time on X (`P2000`, radius, least input increment) with a 0.5 mm retract.

```gcode
G18 G21 G99
G97 S600 M3
G0 X52. Z-20.
G75 R0.5
G75 X30. P2000 F0.05
G0 X100.
M30
```

Vision marks each cycle block with the orange *Recognised, not simulated* marker and draws the contour blocks as written; Chronoblade counts the cycles' time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
