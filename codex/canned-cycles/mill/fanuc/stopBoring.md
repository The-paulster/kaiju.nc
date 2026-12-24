# Boring, spindle stop - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G86`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.stopBoring`  
**KAIJU support:** Simulated (G17)

![The spindle stops at the bottom and the tool rapids out.](stopBoring.svg)

**Steps and makers:** [Bore, stop, rapid out](../../library/holes/stopBoring.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 63. [All manuals](../../library/manuals.md)

## What the machine does

Bores in, stops the spindle, and rapids out.

1. Position and rapid to R.
2. Feed to Z.
3. Stop the spindle and rapid back to R (G99) or the starting height (G98).

## Words

| Word | Meaning |
| --- | --- |
| X, Y, Z, R, F | As for G81 |

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move of the cycle from the hole's position, with each move linked to its source line and Trace occurrence. Chronoblade times feeds at F, rapids at the machine's rapid rate. Modal holes repeat the cycle at each new X/Y until `G80`.

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

```gcode
G17 G90 G94
G0 X0. Y0. Z10.
G99 G86 X10. Y0. Z-10. R2. F100.
X20.
G80
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G86 |
| Haas NGC mill | G86 (bore and stop) |
| Hurco ISNC | G86 (bore rapid out) |
| Hurco BNC | Not this cycle: G86 is bore orient there |
| LinuxCNC | G86 |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for these controls.

The other makers' codes: [Haas mill G-codes](https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---g-codes.html); [Hurco NC G-code table](https://support.hurco.com/wp-content/uploads/hurco_mill/NC_Programming/G_Code_Table.htm); [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html).

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
