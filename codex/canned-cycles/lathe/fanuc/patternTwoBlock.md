# Pattern roughing, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G73`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.patternTwoBlock`  
**KAIJU support:** Recognised

![The whole shape is cut several times, each time a little closer.](patternRepeating.svg)

**Steps and makers:** [Roughing by repeating the shape](../../library/turning/patternRepeating.md)

## Controller purpose

Repeats an offset contour with progressively reduced stock offsets.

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

`G73` repeats the whole contour three times (`R3`), starting 6 mm out on X (`U6.`, radius) and 1 mm out on Z (`W1.`), which suits forgings and castings that already follow the shape.

```gcode
G18 G21 G99
G97 S800 M3
G0 X60. Z5.
G73 U6. W1. R3
G73 P100 Q200 U0.4 W0.1 F0.25
N100 G0 X20. Z2.
G1 Z-20. F0.1
X40. Z-30.
N200 X52.
G70 P100 Q200
G0 X100. Z100.
M30
```

Vision marks each cycle block with the orange *Recognised, not simulated* marker and draws the contour blocks as written; Chronoblade counts the cycles' time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
