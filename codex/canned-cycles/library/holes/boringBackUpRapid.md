# Bore, stop at an angle, back up, rapid out

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The spindle stops at a fixed angle, the tool feeds up a short way, then rapids out without shifting.](boringBackUpRapid.svg)

1. Rapid over the hole, then down to D below R.
2. Feed to Z.
3. Wait for P and stop the spindle at its fixed angle.
4. Feed up by K.
5. Rapid out.

The figure in the manual marks a last part of the bore, `Q`, but doesn't say what changes there.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G78` | `D`, `K`, `Q` and `P` can be left out | p. 14-64 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-64. [All manuals](../manuals.md)
