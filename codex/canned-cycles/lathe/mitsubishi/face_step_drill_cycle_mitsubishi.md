# Step drilling with a wait after every peck, special format - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G83.1`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_step_drill_cycle_mitsubishi`  
**Cycle files:** `face_step_drill_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The drill stays in the hole and backs off a little after each peck, just enough to break the chip.](highSpeedPeck.svg)

**Steps and makers:** [Peck drilling, chip break](../../library/holes/highSpeedPeck.md), [Chip break by waiting](../../library/holes/chipBreakDwell.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 491. [All manuals](../../library/manuals.md)

## What the machine does

Drills in pecks of `Q`. After every peck it waits for `P` and backs off a little to break the chip. It comes out at rapid.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| Q | Size of every peck, as a radius, in the smallest step |
| P | Wait after every peck, in milliseconds |
| F | Feed |
| L | Number of holes |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- This is for controls set to the mill-style drilling codes, parameter 1265 bit 2. The number of holes is `L`.
- On the control the plane decides the way: `G17` drills along Z. This card always drills along Z.
- How far it backs off is parameter 8012 on the control and KAIJU's chip-break retract here.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z5.
G83.1 Z-18. R-3. Q8000 P200 F0.1
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G83.1` (special format, parameter 1265 bit 2 at 1) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
