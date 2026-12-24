# Boring, manual return - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.manualBoring`  
**KAIJU support:** Simulated (G17)

![The spindle stops at the bottom and the machine waits for you to move the tool out by hand.](manualBoring.svg)

**Steps and makers:** [Bore, stop, moved out by hand](../../library/holes/manualBoring.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 67. [All manuals](../../library/manuals.md)

## What the machine does

Bores in and waits at the bottom for you to move the tool out by hand.

1. Position and rapid to R.
2. Feed to Z.
3. Dwell for P milliseconds, if given.
4. Stop the spindle and hold. You move the tool out by hand.
5. At cycle start, rapid to R (G99) or the starting height (G98), and start the spindle.

## Words

| Word | Meaning |
| --- | --- |
| X, Y, Z, R, F | As for G81 |
| P | Optional dwell at the bottom in milliseconds |

## What KAIJU draws and times

**Simulated (G17).** Vision draws every move the program makes, with each move linked to its source line and Trace occurrence. The way out is drawn as a rapid. Chronoblade times feeds at F, rapids at the machine's rapid rate, and the dwell at P. **The time you take to move the tool out by hand isn't counted.**

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

The tool feeds to `Z-20.` and dwells 2 s (`P2000`). You move it out, then cycle start takes it to `R2.`.

```gcode
G17 G90 G94
G0 X0 Y0 Z10.
M3 S500
G99 G88 X20. Y0 Z-20. R2. P2000 F80.
G80
M30
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G88 |
| Mitsubishi M800/M80 | G88 |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for the FANUC and Haas codes.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
