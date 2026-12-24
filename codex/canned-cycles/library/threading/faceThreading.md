# Thread on the face (scroll)

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tool feeds toward the center in step with the spindle, so the thread is a spiral on the face of the part.](faceThreading.svg)

1. Move in along Z to the depth of this pass.
2. Feed toward the center in step with the spindle, one pitch C each turn, down to the diameter Q.
3. Pull out along Z.
4. Rapid back to the start, then repeat deeper each time until the depth I.

It works outward too: the thread runs from X to Q, whichever is larger.

**In KAIJU:** [Threading the face in passes - Fagor](../../lathe/fagor/face_thread_cycle_fagor.md) `G87`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G33`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| Fagor 8055 lathe | `G87` | `I` depth along Z, `B` first pass, `D` gap, `C` pitch, `J` run-out, `V` starts | p. 193 |
| NUM Flexium | `G33` | `EA90` turns the same cycle into a face thread | p. 245 |
| Siemens ONE | `CYCLE99` | Set to "face thread" | p. 1139 |

Drawn by KAIJU from the description in Fagor 8055 T programming manual, soft V01.3x, p. 193. [All manuals](../manuals.md)
