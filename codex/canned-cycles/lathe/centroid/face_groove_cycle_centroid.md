# Pecking or grooving into the face - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G74`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_groove_cycle_centroid`  
**Cycle files:** `face_groove_cycle_centroid`  
**KAIJU support:** Simulated

![The tool pecks into the end of the part, steps over in X, and does it again.](facePeck.svg)

**Steps and makers:** [Face drilling or grooving in pecks](../../library/turning/facePeck.md)  
**Source:** Centroid lathe G and M codes, PDF p. 17. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the face along Z, backing off a little after each peck so the chip breaks. With X it steps over and pecks again until it reaches X, which cuts a wide groove. Without X it drills one hole. It works in one line, with I and K, or in two lines, with P and Q.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck |

Second line:

| Word | Meaning |
| --- | --- |
| X | Where the last cut is |
| Z | Depth |
| P | Step along X, as a radius |
| I | Step along X, as a radius, in the one-line form |
| Q | Size of every peck along Z |
| K | Size of every peck along Z, in the one-line form |
| R | How far it moves away at the bottom, but not in the first cut |
| D | How far it moves away at the bottom, in the one-line form |
| L | Wait at the bottom, in seconds |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- In the first cut the tool doesn't move away from the wall at the bottom, because there is stock on both sides.
- L is a wait at the bottom of each cut, in seconds.
- P, Q and D without a decimal point count in the smallest step in KAIJU. On the machine, parameters 245 and 246 decide that.
- In the one-line form the machine takes the back-off after a peck from what was set before. KAIJU uses **G73 chip-break retract** in its machine settings.

```gcode
G21 G99
G97 S1000 M3
G0 X40. Z2.
G74 R0.5
G74 X28. Z-10. P3. Q5. R0.2 L0.5 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G74` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
