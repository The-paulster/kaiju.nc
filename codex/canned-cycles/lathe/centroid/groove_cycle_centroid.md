# Pecking or grooving into the side - Centroid

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G75`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.groove_cycle_centroid`  
**Cycle files:** `groove_cycle_centroid`  
**KAIJU support:** Simulated

![The blade pecks toward the center, moves along Z, and does it again.](groovePeck.svg)

**Steps and makers:** [Grooving in pecks](../../library/turning/groovePeck.md)  
**Source:** Centroid lathe G and M codes, PDF p. 19. [All manuals](../../library/manuals.md)

## What the machine does

Pecks into the side along X, backing off a little after each peck so the chip breaks. With Z it steps along and pecks again until it reaches Z. It works in one line, with I and K, or in two lines, with P and Q.

## Words

First line:

| Word | Meaning |
| --- | --- |
| R | How far it backs off after a peck, as a radius |

Second line:

| Word | Meaning |
| --- | --- |
| X | Depth |
| Z | Where the last cut is |
| P | Size of every peck along X, as a radius |
| I | Size of every peck along X, as a radius, in the one-line form |
| Q | Step along Z |
| K | Step along Z, in the one-line form |
| R | How far it moves away at the bottom, but not in the first cut |
| D | How far it moves away at the bottom, in the one-line form |
| L | Wait at the bottom, in seconds |
| F | Feed |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- In the first cut the tool doesn't move away from the wall at the bottom, because there is stock on both sides.
- P and I are radii, and so is the back-off.
- L is a wait at the bottom of each cut, in seconds.
- P, Q and D without a decimal point count in the smallest step in KAIJU. On the machine, parameters 245 and 246 decide that.
- In the one-line form the machine takes the back-off after a peck from what was set before. KAIJU uses **G73 chip-break retract** in its machine settings.

```gcode
G21 G99
G97 S1000 M3
G0 X42. Z-10.
G75 R0.5
G75 X30. Z-16. P4. Q3. R0.2 L0.5 F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Centroid | `G75` (T series) |

Presets with this cycle: **Centroid lathe (T-Series)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
