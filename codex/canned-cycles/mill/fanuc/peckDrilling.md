# Peck drilling - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.peckDrilling`  
**KAIJU support:** Simulated (G17)

![Three stages of a G83 hole: each peck feeds down by Q, rapids back to R, then rapids down to just above the last depth.](peckDrilling.svg)

**Steps and makers:** [Peck drilling, full retract](../../library/holes/peckDrilling.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 51. [All manuals](../../library/manuals.md)

## What the machine does

Drills in pecks of Q, clearing chips by returning to R after every peck.

1. Position and rapid to R.
2. Feed down by Q.
3. Rapid back to R.
4. Rapid back down to just above the last bottom (the machine's peck clearance).
5. Feed down a further Q, and repeat until Z.
6. Rapid back to R (G99) or the starting height (G98).

## Words

| Word | Meaning |
| --- | --- |
| X, Y, Z, R, F | As for G81 |
| Q | Depth of each peck, positive |

## Machine parameter

**Peck clearance** (machine page → Cycles; FANUC parameter, default 1 mm; a value you enter is in program units): how far above the last bottom the tool rapids back to before feeding again.

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move of the cycle from the hole's position, with each move linked to its source line and Trace occurrence. Chronoblade times feeds at F, rapids at the machine's rapid rate. Modal holes repeat the cycle at each new X/Y until `G80`.

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

```gcode
G17 G90 G94
G0 X0. Y0. Z10.
G99 G83 X10. Y0. Z-10. R2. Q4. F100.
X20.
G80
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G83 |
| Haas NGC mill | G83 (with I/J/K variable pecks: [Peck drilling - Haas](../haas/peck_cycle_haas.md)) |
| Hurco ISNC / BNC | G83 |
| LinuxCNC | G83 |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for these controls.

The other makers' codes: [Haas mill G-codes](https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---g-codes.html); [Hurco NC G-code table](https://support.hurco.com/wp-content/uploads/hurco_mill/NC_Programming/G_Code_Table.htm); [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html).

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
