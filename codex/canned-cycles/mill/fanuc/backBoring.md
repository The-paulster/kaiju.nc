# Back boring - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.backBoring`  
**KAIJU support:** Depth marker only

![With the spindle stopped, the bar shifts by Q and rapids down through the hole to R below the part. It shifts back, starts, and feeds up to Z, then stops, shifts by Q and leaves the way it came.](backBoring.svg)

**Steps and makers:** [Back boring](../../library/holes/backBoring.md)

## Controller purpose

Orients and shifts the tool to bore a back face.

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

The tool shifts by `Q2.` past the bore, rapids down to `R-25.` below the part, shifts back and feeds up to `Z-5.`. Back boring returns to the initial level, so it's programmed with `G98`.

```gcode
G17 G90 G94
G0 X0 Y0 Z10.
M3 S500
G98 G87 X20. Y0 Z-5. R-25. Q2. P1000 F80.
G80
M30
```

Vision shows a depth marker at the hole and Chronoblade counts the cycle's time as unknown.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
