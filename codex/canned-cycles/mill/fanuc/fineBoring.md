# Fine boring - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.fineBoring`  
**KAIJU support:** Simulated (G17)

![The spindle stops at a fixed angle, the tool shifts off the wall by Q, rapids out, and shifts back.](fineBoring.svg)

**Steps and makers:** [Fine boring](../../library/holes/fineBoring.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 46. [All manuals](../../library/manuals.md)

## What the machine does

Bores in, stops the spindle at a fixed angle, shifts the tool off the wall by Q and rapids out without marking the bore.

1. Position and rapid to R.
2. Feed to Z.
3. Dwell for P milliseconds, if given.
4. Oriented spindle stop and a small shift by Q (not drawn).
5. Rapid back to R (G99) or the starting height (G98).

## Words

| Word | Meaning |
| --- | --- |
| X, Y, Z, R, F | As for G81 |
| Q | Shift away from the wall before retracting |
| P | Optional dwell at the bottom in milliseconds, or in seconds with a decimal point (Haas) |

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move of the cycle from the hole's position, with each move linked to its source line and Trace occurrence. Chronoblade times feeds at F, rapids at the machine's rapid rate, and dwells at P. Modal holes repeat the cycle at each new X/Y until `G80`.

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

```gcode
G17 G90 G94
G0 X0. Y0. Z10.
G99 G76 X10. Y0. Z-10. R2. F100.
X20.
G80
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G76 |
| Haas NGC mill | G76 |
| Hurco ISNC / BNC | G76 (bore orient); BNC also uses G86 |
| LinuxCNC | Not this cycle: G76 is lathe threading there |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for these controls.

The other makers' codes: [Haas mill G-codes](https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---g-codes.html); [Hurco NC G-code table](https://support.hurco.com/wp-content/uploads/hurco_mill/NC_Programming/G_Code_Table.htm); [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html).

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
