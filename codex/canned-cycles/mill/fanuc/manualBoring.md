# Boring, manual return - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.manualBoring`  
**KAIJU support:** Depth marker only

![The spindle stops at the bottom and the machine waits for you to move the tool out by hand.](manualBoring.svg)

**Steps and makers:** [Bore, stop, moved out by hand](../../library/holes/manualBoring.md)

## Controller purpose

Bores, dwells, stops spindle; withdrawal is manual.

The FANUC machining-center cycle family is described in the FANUC Series 30i/31i/32i-B operator's manual (B-64484EN), drilling canned-cycle chapter. This entry identifies the basic family; controller options and parameter-dependent variants need separate implementations.

## Binding and current behavior

This entry appears on the machine page's **Cycles** tab. FANUC / ISO pre-binds
its common command; type another code there to rebind it, or clear it. The mill
binding is independent of the lathe table. Its **Codex** link opens this page.

The current behavior script retains authored Z depth, R retract plane, Q and P,
and the initial plane. Vision shows a schematic R-to-Z depth marker at each
recognized hole site. It does not generate the controller sequence described above.
Chronoblade emits an unknown-time row instead of estimating the cycle as an ordinary move.

Peck/re-entry clearances, dwell duration, spindle reversal/orientation, tool shift,
and manual return are not simulated by this entry. The marker must not be read
as a complete cutting path. Expanded motion requires a future behavior implementation.

## Example

The tool feeds to `Z-20.`, dwells 2 s (`P2000`) and the spindle stops; the operator jogs it out, then cycle start returns it to `R2.`.

```gcode
G17 G90 G94
G0 X0 Y0 Z10.
M3 S500
G99 G88 X20. Y0 Z-20. R2. P2000 F80.
G80
M30
```

Vision shows a depth marker at the hole and Chronoblade counts the cycle's time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
