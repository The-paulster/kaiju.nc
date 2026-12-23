# Tapping with a tap lift

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![The tap starts cutting below R and backs out to a height above R, so it clears the thread before the spindle turns forward again.](tapLift.svg)

1. Rapid over the hole, then down to K below R.
2. Feed to Z.
3. Reverse the spindle and wait for P.
4. Feed up to D above R. Wait, then turn the spindle forward.
5. Rapid up to the start height with `G98`, or back down to R with `G99`.

`H0` is a floating tap. Above 0 it's rigid, and H is the return speed in percent.

## Known to use this style

| Control | Code | Details | Where it's described |
| --- | --- | --- | --- |
| Mazak | `G84` | `D` lift, `K` start; both can be left out | p. 14-68 |
| Mazak | `G74` | Left hand | p. 14-60 |

Drawn by KAIJU from the description in Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E, p. 14-68. [All manuals](../manuals.md)
