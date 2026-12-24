# Face tapping - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G84`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.face_tap_cycle_mitsubishi`  
**Cycle files:** `face_tap_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores along Z at a distance from the center, while the spindle holds the part still.](liveToolFace.svg)

**Steps and makers:** [Holes in the face, off center](../../library/turning/liveToolFace.md), [Tapping, right hand](../../library/holes/tapping.md), [Peck tapping, chip break](../../library/holes/peckTapChipBreak.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 442. [All manuals](../../library/manuals.md)

## What the machine does

Taps along Z into the face: feeds in to the depth, waits with `P`, reverses the tap and feeds back out to R. With `Q` it taps in pecks and backs off a little after each one.

## Words

| Word | Meaning |
| --- | --- |
| Z | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| D | Spindle that turns the tap |
| F | Feed |
| K | Number of holes |

`W` gives Z as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- `D` picks the spindle that turns the tap.
- How far it backs off is parameter 8018 on the control and KAIJU's chip-break retract here. Parameter 1272 bit 4 can make it come out to R after every peck instead, which has its own card.
- When tap and feed are locked together, `F` is the lead of the tap. KAIJU reads `F` as the feed that is on, so use feed per turn.
- `E`, threads per inch, isn't read: write `F`.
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
| Mitsubishi | `G84` |

Presets with this cycle: **Mitsubishi lathe, G-code list 2 (M800/M80)** and **Mitsubishi lathe, G-code list 3 (M800/M80)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
