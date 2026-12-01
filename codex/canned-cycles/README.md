# Canned cycle Codex

[Back to KAIJU Codex](../README.md)

Each entry identifies a behavior, its common G command, and its current KAIJU support.
The common command is a reference; the selected profile owns the actual binding.
FANUC / ISO pre-binds the milling entries and the lathe entries.

**Recognised** means KAIJU knows the block is a cycle, so its words are never drawn as a
move, but the cycle itself isn't simulated: Vision shows an orange *Recognised, not
simulated* marker, Chronoblade counts its time as unknown, and Alert adds an information note.
**Simulated (G17, G90)** means Vision draws every move of the cycle (positioning, pecks,
dwells and retracts) and Chronoblade times it, for absolute (G90) cycles in the XY plane.
**Depth marker only** means a schematic depth line, without individual passes or cycle time;
Chronoblade counts these operations as unknown time.

## Milling cycles

| Common command | Entry | KAIJU support |
| --- | --- | --- |
| G81 | [Drilling - FANUC](mill/fanuc/drilling.md) | Simulated (G17, G90) |
| G82 | [Counterboring / dwell drilling - FANUC](mill/fanuc/spotDrilling.md) | Simulated (G17, G90) |
| G83 | [Peck drilling - FANUC](mill/fanuc/peckDrilling.md) | Simulated (G17, G90) |
| G73 | [High-speed peck drilling - FANUC](mill/fanuc/highSpeedPeck.md) | Simulated (G17, G90) |
| G74 | [Left-hand tapping - FANUC](mill/fanuc/leftTapping.md) | Simulated (G17, G90) |
| G84 | [Tapping - FANUC](mill/fanuc/tapping.md) | Simulated (G17, G90) |
| G76 | [Fine boring - FANUC](mill/fanuc/fineBoring.md) | Simulated (G17, G90) |
| G85 | [Boring, feed out - FANUC](mill/fanuc/feedBoring.md) | Simulated (G17, G90) |
| G86 | [Boring, spindle stop - FANUC](mill/fanuc/stopBoring.md) | Simulated (G17, G90) |
| G87 | [Back boring - FANUC](mill/fanuc/backBoring.md) | Depth marker only |
| G88 | [Boring, manual return - FANUC](mill/fanuc/manualBoring.md) | Depth marker only |
| G89 | [Boring, dwell and feed out - FANUC](mill/fanuc/dwellBoring.md) | Simulated (G17, G90) |

## Lathe cycles

| Common command | Entry | KAIJU support |
| --- | --- | --- |
| G70 | [Finishing - FANUC](lathe/fanuc/finishing.md) | Recognised |
| G71 | [OD/ID roughing, two-block - FANUC](lathe/fanuc/roughingTwoBlock.md) | Recognised |
| G72 | [Facing roughing, two-block - FANUC](lathe/fanuc/facingTwoBlock.md) | Recognised |
| G73 | [Pattern roughing, two-block - FANUC](lathe/fanuc/patternTwoBlock.md) | Recognised |
| G74 | [Face peck drilling / grooving, two-block - FANUC](lathe/fanuc/faceGroovingTwoBlock.md) | Recognised |
| G75 | [OD/ID peck grooving, two-block - FANUC](lathe/fanuc/groovingTwoBlock.md) | Recognised |
| G76 | [Threading, two-block - FANUC](lathe/fanuc/threadingTwoBlock.md) | Recognised |

