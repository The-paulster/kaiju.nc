# Tapping - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.tapping`  
**KAIJU support:** Simulated (G17)

![The tap feeds in, the spindle reverses at the bottom, the tap feeds out, and the spindle starts forward again.](tapping.svg)

**Steps and makers:** [Tapping, right hand](../../library/holes/tapping.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 57. [All manuals](../../library/manuals.md)

## What the machine does

Taps a right-hand thread: feeds in, reverses the spindle, feeds out.

1. Position and rapid to R.
2. Feed to Z with the spindle forward.
3. Dwell for P milliseconds, if given.
4. Reverse the spindle and feed back out to R.
5. Dwell for P again, and turn the spindle forward.
6. With G98, rapid up to the starting height.

## Words

| Word | Meaning |
| --- | --- |
| X, Y, Z, R | As for G81 |
| F | Feed; for a tap this is pitch × spindle speed |
| P | Optional dwell at the bottom and again at R, in milliseconds, or in seconds with a decimal point (Haas) |

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move of the cycle from the hole's position, with each move linked to its source line and Trace occurrence. Chronoblade times feeds at F, rapids at the machine's rapid rate, and dwells at P. Modal holes repeat the cycle at each new X/Y until `G80`.

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

```gcode
G17 G90 G94
G0 X0. Y0. Z10.
G99 G84 X10. Y0. Z-10. R2. F100.
X20.
G80
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G84 (rigid tapping with M29 or a parameter) |
| Haas NGC mill | G84 |
| Hurco ISNC | G84; rigid [G84.2](../hurco/rigidTapping.md) / [G84.3](../hurco/leftRigidTapping.md), recognised only |
| Hurco BNC | G84; G88 is rigid tapping |
| LinuxCNC | G84 |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for these controls.

The other makers' codes: [Haas mill G-codes](https://haascnc.com/service/online-operator-s-manuals/mill-operator-s-manual/mill---g-codes.html); [Hurco NC G-code table](https://support.hurco.com/wp-content/uploads/hurco_mill/NC_Programming/G_Code_Table.htm); [LinuxCNC G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html).

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
