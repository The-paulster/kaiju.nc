# Face boring, dwell, out by hand - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_dwell_manual_bore_cycle_haas`  
**Cycle files:** `face_dwell_manual_bore_cycle_haas`  
**KAIJU support:** Simulated

![The spindle stops at the bottom and the machine waits for you to move the tool out by hand.](manualBoring.svg)

**Steps and makers:** [Bore, stop, moved out by hand](../../library/holes/manualBoring.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Haas SL-Series lathe operator's manual, June 2005, p. 157. [All manuals](../../library/manuals.md)

## What the machine does

Feeds to Z, waits there for P and stops the spindle. The program waits while you move the tool out by hand, and goes on at cycle start.

## Words

| Word | Meaning |
| --- | --- |
| Z | Bottom of the hole |
| R | Where the feed starts |
| P | Wait at the bottom, in seconds when written with a decimal point |
| F | Feed |
| L | Number of holes, with U or W the distance between them |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- R is a place, not a distance as on a FANUC lathe.
- KAIJU doesn't stop here: it draws the way out as a rapid move, and the time by hand isn't counted.
- The current manual names G88 for live tools but has no page for it. The words here are the older SL manual's.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X0. Z10.
G88 Z-15. R2. P500 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G88` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
