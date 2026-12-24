# OD/ID roughing - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G71`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.rough_cycle_haas`  
**Cycle files:** `rough_cycle_haas`  
**KAIJU support:** Simulated

![Layer after layer is cut along Z down to a shape, then one pass follows the shape and leaves stock for finishing.](roughingAlongZ.svg)

**Steps and makers:** [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along Z, with hollows](../../library/turning/roughingPockets.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 327. [All manuals](../../library/manuals.md)

## What the machine does

Cuts layer after layer along Z, D deep each, and stops each one short of the shape. The tool pulls away at 45 degrees and rapids back for the next. Then it follows the shape once to clean up the steps, and once more if I or K gives extra stock. When the first line of the shape names both X and Z, it follows the shape after every layer, so the shape can have hollows.

## Words

First line:

| Word | Meaning |
| --- | --- |
| U | Depth of cut, as a radius |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Depth of cut, as a radius |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| I | Extra stock on X, taken off by one more pass, as a radius |
| K | Extra stock on Z, taken off by one more pass |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without a first line, the pull-away is Setting 287 on the machine. KAIJU uses the peck clearance from its machine settings.
- Without D the machine uses Setting 286. KAIJU can't read it, so it asks for D.
- With I or K, KAIJU cleans up at the extra stock first, then makes one more pass that leaves U and W.
- The two-line form is G71 U R, then G71 P Q. The current manual writes it out for G72 only.
- R1 for hollows, on older controls set to YASNAC, isn't followed.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X40. Z2.
G71 P10 Q20 D4. I0.5 K0.1 U1. W0.2 F0.3
N10 G0 X24.
G1 Z-10.
N20 X40.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G71` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
