# Facing roughing - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G72`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_rough_cycle_haas`  
**Cycle files:** `face_rough_cycle_haas`  
**KAIJU support:** Simulated

![Layers are cut toward the center instead of along the part.](roughingAlongX.svg)

**Steps and makers:** [Roughing along X](../../library/turning/roughingAlongX.md)  
**Source:** Haas lathe operator's manual, NGC, 2022, p. 329. [All manuals](../../library/manuals.md)

## What the machine does

Like G71, but the layers go along X, each D further along Z. The tool stops short of the shape, pulls away at 45 degrees and rapids back out. At the end it follows the shape once, and once more if I or K gives extra stock.

## Words

First line:

| Word | Meaning |
| --- | --- |
| W | Depth of cut |
| R | How far the tool pulls away after a layer |

Second line:

| Word | Meaning |
| --- | --- |
| P | First line of the shape |
| Q | Last line of the shape |
| D | Depth of cut |
| U | Stock left on X, as a diameter |
| W | Stock left on Z |
| I | Extra stock on X, taken off by one more pass, as a radius |
| K | Extra stock on Z, taken off by one more pass |
| F | Feed |

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- Without a first line, the pull-away is Setting 287 on the machine. KAIJU uses the peck clearance from its machine settings.
- Without D the machine uses Setting 286. KAIJU can't read it, so it asks for D.
- The two-line form is G72 W R, then G72 P Q.
- The extra pass for I and K is described in the older SL manual.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X40. Z2.
G72 P10 Q20 D3. U1. W0.2 F0.3
N10 G0 Z-4.
G1 X20.
N20 Z2.
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G72` |

Presets with this cycle: **Haas lathe (NGC)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
