# Rigid tapping

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle and Z are locked together, so the tap follows its thread exactly in and out.](rigidTapping.svg)

1. Rapid over the hole, then down to R. The spindle stops and is locked to Z.
2. Turn and feed to Z together, one pitch per turn.
3. Stop, then reverse.
4. Turn and feed back up to R together, then the spindle stops. With `G98` the tool goes up to the start height.

No floating holder is needed, and many controls can come out faster than they went in.

**In KAIJU:** [Rigid tapping - Hurco ISNC](../../mill/hurco/rigidTapping.md) `G84.2`, [Left-hand rigid tapping - Hurco ISNC](../../mill/hurco/leftRigidTapping.md) `G84.3`, [Face tapping - Centroid](../../lathe/centroid/face_tap_cycle_centroid.md) `G84`, [Face tapping - Haas](../../lathe/haas/face_tap_cycle_haas.md) `G84`, [Face tapping, live tool - Haas](../../lathe/haas/face_live_tap_cycle_haas.md) `G95`, [Side tapping, live tool - Haas](../../lathe/haas/side_tap_cycle_haas.md) `G195`, [Face tapping, tap and feed locked together - Mazak](../../lathe/mazak/face_sync_tap_cycle_mazak.md) `G84.2`, [Side tapping, tap and feed locked together - Mazak](../../lathe/mazak/side_sync_tap_cycle_mazak.md) `G88.2`, [Tapping, tap and feed locked together, special format - Mitsubishi](../../lathe/mitsubishi/face_sync_tap_cycle_mitsubishi.md) `G84.2`

**Not supported in KAIJU yet, and why:** [Canned cycles - NUM](../../lathe/num/num_cycles.md) `G84`

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G84` | `M29` before it, or a parameter | p. 75 |
| Haas | `G84` | Always rigid; `J` speeds up the way out | p. 361 |
| Mitsubishi | `G84` | `,R1` in the block | p. 371 |
| Mazak | `G84.2`, `G84.3` | Right and left hand; or `H` in `G84` | p. 14-72 |
| Siemens | `CYCLE84` |  | Job Planning, p. 649 |
| Siemens, ISO mode | `G84` |  | PDF p. 124 |
| Heidenhain | `207` |  | p. 130 |
| Heidenhain | `18` | One way only; you write the way out | p. 489 |
| Hurco | `G88` | BNC mode | PDF p. 456 |
| Centroid | `G84` |  | PDF p. 24 |
| NUM | `G84` |  | PDF p. 331 |
| NUM Flexium | `G84` | With `K`, the pitch; `EK` speeds up the way out | p. 217-220 |
| NUM Flexium | `G39+` | Only backs a stuck tap out: `M3` or `M4`, the pitch `K` and the distance `Z` | p. 221-222 |
| Fagor 8055 | `G84` | `R1`; `J` speeds up the way out | p. 168-170 |
| Fagor 8055 lathe | `G83` | `B0` with `R1` | p. 176-178 |
| Acu-Rite | `G84` | `S1` | p. 150 |
| Mitsubishi lathe | `G84.2` |  | p. 496 |
| Haas lathe | `G84` |  | p. 349 |
| Haas lathe | `G184` | Left hand | p. 373 |
| Haas lathe | `G95` | For driven tools | p. 374 |
| Haas | `G174`, `G184` | Taps at any angle, with X, Y and Z moving together | p. 392 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 75. [All manuals](../manuals.md)
