# Face peck drilling / grooving, two-block - FANUC

[Cycle list](../README.md) | [KAIJU Codex](../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.faceGroovingTwoBlock`  
**KAIJU support:** Recognised

## Controller purpose

Pecks along Z; X stepping can produce multiple face grooves.

The entry targets the FANUC turning cycle family with conventional system-A/B words, listed in the [FANUC 0i Model D operator manual](https://cnchospital.com.tr/wp-content/uploads/2021/12/B-64304EN_03.pdf). It does not represent every FANUC G-code system or a Haas variant.

## Current KAIJU behavior

**Recognised.** FANUC / ISO lathe tables bind this entry to its common command,
and you can rebind or clear it in the **Lathe cycles** list. KAIJU knows the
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

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
