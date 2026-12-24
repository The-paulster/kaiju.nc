# Back boring - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G87`  
**Machine mode:** Mill  
**Entry ID:** `cycle.mill.fanuc.backBoring`  
**KAIJU support:** Simulated (G17)

![With the spindle stopped, the bar shifts by Q and rapids down through the hole to R below the part. It shifts back, starts, and feeds up to Z, then stops, shifts by Q and leaves the way it came.](backBoring.svg)

**Steps and makers:** [Back boring](../../library/holes/backBoring.md)  
**Source:** FANUC 0i-F mill manual, B-64604EN-2/01, p. 65. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a larger bore from underneath, through a smaller hole.

1. Position over the hole at the starting height, and stop the spindle at a fixed angle.
2. Shift by Q, away from the cutting tip.
3. Rapid down through the hole to R, which is **below** the part.
4. Shift back by Q and start the spindle.
5. Feed **up** to Z.
6. Dwell for P milliseconds, if given. Stop at the fixed angle and shift by Q again.
7. Rapid up to the starting height, shift back and start the spindle.

## Words

| Word | Meaning |
| --- | --- |
| X, Y | Hole position |
| R | Where the cut starts, below the part |
| Z | Where the cut ends, above R |
| Q | Shift that takes the tool through the hole, positive |
| P | Optional dwell at Z in milliseconds |
| F | Feed |

## What KAIJU draws and times

**Simulated (G17).** Vision draws the way down to R, the cut up to Z and the way out, with each move linked to its source line and Trace occurrence. Chronoblade times the feed at F, rapids at the machine's rapid rate, and the dwell at P. The small shifts by Q aren't drawn or timed: a machine setting chooses their direction (FANUC parameter 5148, Haas Setting 27).

The tool always goes back to the starting height, also with `G99`, which isn't used with this cycle. A block with R above Z isn't a back boring cycle: it shows a depth marker with the reason.

`G91` and `K` or `L` repeats work: each repeat takes the X and Y step again, and in `G90` it drills the same place again. `K0` or `L0` only stores the cycle: nothing is drawn or timed. Cycles in the G18/G19 planes aren't simulated. Those blocks show a depth marker with the reason, and their time is counted as unknown, never guessed.

The tool rapids down to `R-25.` below the part and feeds up to `Z-5.`.

```gcode
G17 G90 G94
G0 X0 Y0 Z10.
M3 S500
G98 G87 X20. Y0 Z-5. R-25. Q2. P1000 F80.
G80
M30
```

## Commands by machine

| Control | Code for this behaviour |
| --- | --- |
| FANUC 0i-MF / 30i-MB | G87 |
| Haas NGC mill | G77 |
| Mitsubishi M800/M80 | G87, with the shift in `I` and `J`, or `Q` by parameter |

Bind the code your control uses on the machine page → **Cycles**. Built-in presets already do this for the FANUC and Haas codes.

## Variant ownership

A different controller behavior gets a new entry ID and behavior script. Rebinding this entry changes its trigger word; it does not change its parameter format or algorithm. New implementations must keep this page and their support label aligned.
