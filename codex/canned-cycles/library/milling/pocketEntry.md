# Ways into the metal

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Four ways a pocket cycle gets down to depth: straight, on a helix, on a ramp back and forth, or into a hole drilled before.](pocketEntry.svg)

- Straight down (`Q366=0`) needs a cutter that can cut at its center.
- The helix (`1`) and the ramp back and forth (`2`) work with the ones that can't, at an angle from the tool table or the cycle.
- With a hole drilled first, the cutter can drop straight in.

The cutter enters the metal at the depth feed rate. The rest of the pocket follows.

## Known to use this style

| Control | Code | How it's chosen | Where it's described |
| --- | --- | --- | --- |
| Heidenhain | `251` | `Q366`: 0 straight, 1 helix, 2 back and forth | p. 169 |
| Siemens | `POCKET3` | Machining type: center, predrilled, helix or oscillating | Job Planning, p. 662 |
| Siemens | `POCKET4` | Center, predrilled or helix | Job Planning, p. 665 |
| Beckhoff | `SysMillCircularPocket` | Plunge type | PDF p. 88 |
| Anilam | `G177`, `G178` | Straight down into a drilled hole; `G77` and `G78` ramp in | p. 5-43 |
| Acu-Rite | `G177`, `G178` | Straight down; `G77` and `G78` ramp in | p. 176-179 |
| FANUC MANUAL GUIDE i | `G1040` | Tool angle for the way in | p. 422 |
| Haas | `G150` | Straight down; drill first if the cutter can't plunge | p. 378 |

Drawn by KAIJU from the description in Heidenhain TNC 640 cycles manual, 10/2022, p. 169. [All manuals](../manuals.md)
