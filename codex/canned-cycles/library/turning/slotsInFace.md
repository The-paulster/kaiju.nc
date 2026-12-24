# Slots in the face of the part

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![A driven end mill cuts a slot in the face, the spindle turns to the next angle, and it cuts the next one.](slotsInFace.svg)

1. Start the driven tool, turn the part to the angle Q, and rapid to D above the slot.
2. Feed in to the full depth I.
3. Feed toward the center for the length L.
4. Rapid out.
5. Rapid back to the start of the slot.
6. Turn the part by A and cut the next slot, J times.

The spindle is held still while the tool cuts.

**In KAIJU:** [Slots along X in the face with a live tool - Fagor](../../lathe/fagor/face_slot_cycle_fagor.md) `G63`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Fagor 8055 lathe | `G63` | `L` length, `I` depth, `Q` first angle, `A` step, `J` how many, `S` speed of the driven tool | p. 215 |

Drawn by KAIJU from the description in Fagor 8055 T programming manual, soft V01.3x, p. 215. [All manuals](../manuals.md)
