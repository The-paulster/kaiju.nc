# Threading, two-block - FANUC

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G76`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.lathe.fanuc.threadingTwoBlock`  
**Cycle files:** `thread_passes_cycle_fanuc`  
**KAIJU support:** Simulated

![The control cuts the whole thread by itself, a little deeper each pass.](threadingPasses.svg)

**Steps and makers:** [Threading in passes](../../library/threading/threadingPasses.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md)  
**Source:** FANUC 0i-F lathe manual, B-64604EN-1/01, p. 82. [All manuals](../../library/manuals.md)

## What the machine does

Cuts a whole thread. The first pass is `Q` deep, and each later one is thinner so every pass removes the same amount. The tool moves in along one side of the thread. The finishing passes come last, and then it goes back to where it started.

## Words

First line:

| Word | Meaning |
| --- | --- |
| P | Finishing passes, pull-out (tenths of the lead) and angle, 2 digits each |
| Q | Smallest cut, in the smallest step |
| R | Stock for the finishing passes |

Second line:

| Word | Meaning |
| --- | --- |
| X | Bottom of the thread at its end |
| Z | End of the thread |
| R | Taper, as a radius |
| P | Height of the thread, in the smallest step |
| Q | First cut, in the smallest step |
| F | Lead |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The first line's `P` is three numbers of two digits: `P010060` is 1 finishing pass, no pull-out, and a 60 degree thread. Pull-out is in tenths of the lead, at 45 degrees.
- `P` and `Q` count in 0.001 mm without a decimal point: `P920` is 0.92 mm.
- KAIJU moves the start of each pass along Z by its depth times the tangent of half the angle, so the tool cuts on one side. The finishing passes go straight in from there, as in the manual's figure.
- The first line's values stay until the program gives others, so a later cycle can leave it out.

```gcode
G21 G18 G99
G97 S500 M3
G0 X22. Z5.
G76 P010060 Q100 R0.05
G76 X18.16 Z-20. P920 Q300 F1.5
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| FANUC | `G76` (system A), `G76` (system B), `G78` (system C) |
| EMCO | `G78` (WinNC for FANUC 31i, system C) |

FANUC / ISO lathe tables bind this entry to `G76`. Presets with this cycle: **DN Solutions Lynx 2100 / 2600 (FANUC 0i-TF Plus)**, **FANUC lathe, G-code system A (0i-TF / 30i-TB)**, **FANUC lathe, G-code system B (0i-TF / 30i-TB)** and **FANUC lathe, G-code system C (0i-TF / 30i-TB)** (`G78`).

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
