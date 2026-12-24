# Tapping, left hand

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The same moves as right-hand tapping with the spindle turning the other way.](leftTapping.svg)

1. Rapid over the hole, then down to R, spindle turning left.
2. Feed to Z.
3. Wait for P, then turn the spindle right.
4. Feed back up to R. Wait for P, then the spindle turns left again. With `G98` the tool goes up to the start height.

**In KAIJU:** [Left-hand tapping - FANUC](../../mill/fanuc/leftTapping.md) `G74`, [Left-hand rigid tapping - Hurco ISNC](../../mill/hurco/leftRigidTapping.md) `G84.3`, [Face tapping, left hand - Haas](../../lathe/haas/face_left_tap_cycle_haas.md) `G184`, [Face tapping, live tool, left hand - Haas](../../lathe/haas/face_live_left_tap_cycle_haas.md) `G186`, [Side tapping, live tool, left hand - Haas](../../lathe/haas/side_left_tap_cycle_haas.md) `G196`, [Face tapping, left hand - Mitsubishi](../../lathe/mitsubishi/face_left_tap_cycle_mitsubishi.md) `G84.1`, [Side tapping, left hand - Mitsubishi](../../lathe/mitsubishi/side_left_tap_cycle_mitsubishi.md) `G88.1`

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| FANUC | `G74` |  | p. 44 |
| Haas | `G74` | Rigid | p. 351 |
| Mitsubishi | `G74` |  | p. 396 |
| Mazak | `G74` |  | p. 14-60 |
| Siemens, ISO mode | `G74` |  | PDF p. 121 |
| Hurco | `G74` | ISNC mode | PDF p. 435 |
| Syntec | `G74` |  | PDF p. 106 |
| Centroid | `G74` |  | PDF p. 20 |
| Centroid | `G174` | For a tilted head | p. 12-31 |
| Mach4 | `G74` |  | PDF p. 42 |
| LinuxCNC | `G74` |  | web page |
| Siemens | `CYCLE84` | Rigid; the sign of the pitch sets the hand | Job Planning, p. 649 |
| Heidenhain | `207` | Rigid; a negative pitch | p. 130 |
| FANUC MANUAL GUIDE i | `G1002` | Type `REVERS` | p. 341 |

Drawn by KAIJU from the description in FANUC 0i-F mill manual, B-64604EN-2/01, p. 44. [All manuals](../manuals.md)
