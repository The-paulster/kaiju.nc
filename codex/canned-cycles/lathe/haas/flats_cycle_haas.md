# Milling flats while the part turns - Haas

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G77`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

![The part turns slowly and never stops. The end mill moves in and out in time with it, so the cut comes out flat.](flatsTurning.svg)

**Steps and makers:** [Flats milled while the part turns](../../library/turning/flatsTurning.md)  
**Source:** Haas SL-Series lathe operator's manual, June 2005, p. 152. [All manuals](../../library/manuals.md)

## What the machine does

The part turns slowly and never stops. An end mill moves in and out along X in time with it, so each cut comes out flat. It doesn't move along Z.

| Word | Meaning |
| --- | --- |
| J | Distance from the center to the flat |
| L | How many flats, at least 3 |
| K | Diameter of the part, for one flat instead of L |
| I | Angle of the first flat |
| R | Radius of the end mill |
| S | Speed of the part; 6 rpm without S |

## Why KAIJU doesn't support it

- **X follows the angle of the spindle.** Where the tool is depends on how far the part has turned at that moment. A move in KAIJU has a start and an end, and nothing ties it to the spindle's angle.
- **The manual leaves out the moves.** It gives the words and examples, but not how the tool goes in and out, or how many turns the part makes. The time would be a guess.

## What you see instead

Nothing is drawn for the line, because it has no X or Z, and Chronoblade leaves out its time.

```gcode
G21 G18 G99
G97 S10 M3
G0 X115. Z5.
Z-2.
G77 J33. L6 R6.
G0 Z5.
G0 X150. Z100.
M30
```

## Commands by machine

| Control | Code |
| --- | --- |
| Haas | `G77` (older SL lathes, optional) |
