# Tapping, special format - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_mill_tap_cycle_mitsubishi`  
**Cycle files:** `face_mill_tap_cycle_mitsubishi`  
**KAIJU support:** Simulated

![The tap feeds in, the spindle reverses at the bottom, the tap feeds out, and the spindle starts forward again.](tapping.svg)

**Steps and makers:** [Tapping, right hand](../../library/holes/tapping.md), [Peck tapping, chip break](../../library/holes/peckTapChipBreak.md), [Holes in the face, off center](../../library/turning/liveToolFace.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 492. [All manuals](../../library/manuals.md)

## What the machine does

Taps in at the feed, reverses the tap and feeds back out to R. With `P` it waits at the bottom and again at R. With `Q` it taps in pecks and backs off a little after each one.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom and at R, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| F | Feed |
| L | Number of holes |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- This is for controls set to the mill-style drilling codes, parameter 1265 bit 2. The number of holes is `L`.
- On the control the plane decides the way: `G17` drills along Z. This card always drills along Z.
- How far it backs off is parameter 8018 on the control and KAIJU's chip-break retract here. With parameter 1272 bit 4 at 1 the control comes out to R after every peck instead.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X50. Z5.
G84 Z-18. R-3. P500 Q8000 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G84` (special format, parameter 1265 bit 2 at 1) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
