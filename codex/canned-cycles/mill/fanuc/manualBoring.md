# Boring, manual return - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.manualBoring`  
**KAIJU support:** Depth marker only

## Controller purpose

Bores, dwells, stops spindle; withdrawal is manual.

The FANUC machining-center cycle family is described in the FANUC Series 30i/31i/32i-B operator's manual (B-64484EN), drilling canned-cycle chapter. This entry identifies the basic family; controller options and parameter-dependent variants need separate implementations.

## Binding and current behavior

This entry appears under **Milling cycles** in G-code Profiles. FANUC / ISO
pre-binds its common command. Copy a profile to change the word or clear it.
The mill binding is independent of the lathe table. Its **Codex** button opens this page.

The current behavior script retains authored Z depth, R retract plane, Q and P,
and the initial plane. Vision shows a schematic R-to-Z depth marker at each
recognized hole site. It does not generate the controller sequence described above.
Chronoblade emits an unknown-time row instead of estimating the cycle as an ordinary move.

Peck/re-entry clearances, dwell duration, spindle reversal/orientation, tool shift,
and manual return are not simulated by this entry. The marker must not be read
as a complete cutting path. Expanded motion requires a future behavior implementation.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding
this entry changes its trigger word; it does not change its parameter format or
algorithm. New implementations must keep this page and their support label aligned.
