# Threading, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.threadingTwoBlock`  
**KAIJU support:** Recognised

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md)

## Controller purpose

Cuts a thread in repeated synchronized passes with finishing passes.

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

An M20 × 1.5 external thread. First block: one finishing pass, no chamfer, 60° (`P010060`), 0.1 mm minimum cut (`Q100`) and 0.05 mm finishing allowance (`R0.05`). Second block: minor diameter `X18.16`, end `Z-20.`, thread height 0.92 mm (`P920`), first cut 0.3 mm (`Q300`) and the lead `F1.5`.

```gcode
G18 G21 G99
G97 S500 M3
G0 X22. Z5.
G76 P010060 Q100 R0.05
G76 X18.16 Z-20. P920 Q300 F1.5
G0 X100. Z100.
M30
```

Vision marks each cycle block with the orange *Recognised, not simulated* marker and draws the contour blocks as written; Chronoblade counts the cycles' time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
