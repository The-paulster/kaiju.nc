# Slots along Z in the side with a live tool - Fagor

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G62`  
**Machine mode:** Lathe  
**Entry ID:** `cycle.side_slot_cycle_fagor`  
**Cycle files:** `side_slot_cycle_fagor`  
**KAIJU support:** Simulated

![A driven end mill cuts a slot along the part, the spindle turns to the next angle, and it cuts the next one.](slotsAroundPart.svg)

**Steps and makers:** [Slots around the side of the part](../../library/turning/slotsAroundPart.md)  
**Source:** Fagor 8055 T programming manual, soft V01.3x, p. 212. [All manuals](../../library/manuals.md)

## What the machine does

Cuts J slots along the part with a live tool. At each one it feeds in to the full depth I, feeds along Z for the length L, rapids out and rapids back. Then the part turns by A for the next slot. The first one is at the angle Q.

## Words

| Word | Meaning |
| --- | --- |
| X | Where the slot starts |
| Z | Where the slot starts |
| L | Length of the slot; positive mills towards Z- |
| I | Depth of the slot, as a radius |
| Q | Angle of the first slot |
| A | Angle from one slot to the next |
| J | Number of slots |
| D | How far above the part it starts, as a radius |
| F | Feed along the slot; it goes in at the feed from before |
| S | Speed of the live tool; its sign is the way it turns |

`U` gives X and `W` gives Z as a distance from where the tool is.

## What KAIJU draws and times

**Simulated.** Vision draws every move and Chronoblade times it. A word that isn't in the table is refused with the reason, and the cycle's time then counts as unknown.

- The tool goes in at the feed from before the cycle and uses F only along the slot. After the cycle the feed is the one from before.
- S is the speed of the live tool. KAIJU reads it as the spindle's speed, also for the lines after the cycle. With a minus sign, which turns the tool the other way, the cycle has no time.
- Turning the part from slot to slot is timed with the C-axis rapid rate in the machine settings.

```gcode
G71 G18 G95
G97 S1000 M3
G0 X50. Z10. F0.3
G62 X40. Z-5. L20. I3. Q0 A90. J2 D2. F0.1
G0 X100. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Fagor | `G62` (8055 T) |

Presets with this cycle: **Fagor lathe (8055 T)**.

The moves come from a macro you can copy and change: see [Make your own cycle](../../make-your-own.md).
