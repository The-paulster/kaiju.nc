# Side tapping, out after each peck - Mitsubishi

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G88`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_deep_tap_cycle_mitsubishi`  
**Cycle files:** `side_deep_tap_cycle_mitsubishi`  
**KAIJU support:** Simulated

![A driven tool drills, taps or bores toward the center while the spindle holds the part still.](liveToolSide.svg)

**Steps and makers:** [Holes in the side of the part](../../library/turning/liveToolSide.md), [Peck tapping, full retract](../../library/holes/peckTapFullRetract.md)  
**Source:** Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 442. [All manuals](../../library/manuals.md)

## What the machine does

Taps along X into the side in pecks, and feeds all the way back out to R after each one. It is what `G88` with `Q` does when parameter 1272 bit 4 is 1.

## Words

| Word | Meaning |
| --- | --- |
| X | Depth of the hole |
| R | Distance from the tool to where the feed starts: a radius, sign ignored |
| P | Wait at the bottom, in milliseconds |
| Q | Size of every peck, as a radius, in the smallest step |
| D | Spindle that turns the tap |
| F | Feed |
| K | Number of holes |

`U` gives X as a distance from where drilling starts.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- `R` is a distance toward the hole, and its sign doesn't matter: `R3.` and `R-3.` are the same.
- `P` is a wait at the bottom only.
- `D` picks the spindle that turns the tap.
- `E`, threads per inch, isn't read: write `F`.
- Turning `C` to the next hole takes time only when **C rapid rate** is filled in on the machine page. Without it that time is unknown.

```gcode
G21 G18 G99
G97 S1000 M3
G0 X60. Z-10.
G88 X30. R-2. P500 Q5000 F1.
G80
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Mitsubishi | `G88` (parameter 1272 bit 4 at 1) |

No preset binds this entry yet: type the code on the **Cycles** tab of the machine page.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
