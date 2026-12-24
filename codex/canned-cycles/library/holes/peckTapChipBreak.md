# Peck tapping, chip break

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tap reverses a little after each peck to break the chip, without leaving the hole.](peckTapChipBreak.svg)

***d** is how far the tap backs up. It's drawn larger than it really is.*

1. Rapid over the hole, then down to R.
2. Feed down by Q.
3. Reverse the spindle and feed back by d.
4. Turn forward and feed down to a further Q. Repeat until Z.
5. Reverse and feed out.

**In KAIJU:** [Tapping, special format - Mitsubishi](../../lathe/mitsubishi/face_mill_tap_cycle_mitsubishi.md) `G84`, [Face tapping - Mitsubishi](../../lathe/mitsubishi/face_tap_cycle_mitsubishi.md) `G84`, [Face tapping, left hand - Mitsubishi](../../lathe/mitsubishi/face_left_tap_cycle_mitsubishi.md) `G84.1`, [Tapping, tap and feed locked together, special format - Mitsubishi](../../lathe/mitsubishi/face_sync_tap_cycle_mitsubishi.md) `G84.2`, [Side tapping - Mitsubishi](../../lathe/mitsubishi/side_tap_cycle_mitsubishi.md) `G88`, [Side tapping, left hand - Mitsubishi](../../lathe/mitsubishi/side_left_tap_cycle_mitsubishi.md) `G88.1`

## Known to use this style

| Control | Code | What sets d | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G84` | `Q`, with parameter 5200 bit 5 at 0; `d` is parameter 5213. Needs `M29`, or parameter 5104 bit 6 at 1 for a floating tap | p. 83 |
| FANUC | `G74` | Left hand | p. 83 |
| Mitsubishi | `G84` | `Q`; pecking tapping | p. 371 |
| Siemens, ISO mode | `G84` | `Q` | PDF p. 124 |
| Siemens | `CYCLE84` | `_VARI` chip break, `_DAM` peck, `_VRT` retract | Job Planning, p. 649 |
| Heidenhain | `209` | `Q257` peck, `Q256` retract | p. 134 |
| FANUC lathe | `G84` | `Q` | p. 97 |
| Fagor 8055 | `G84` | `R1` with `B` peck, `H` retract | p. 168-169 |
| Okuma | `G273` | Meaning from a code list | code list only |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 83. [All manuals](../manuals.md)
