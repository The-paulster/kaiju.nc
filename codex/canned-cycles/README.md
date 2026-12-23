# Canned cycle Codex

[Back to KAIJU Codex](../README.md)

- [Pictures of every style](library/README.md): 193 kinds of canned cycle, how each one moves, and the makers known to use it.
- [Make your own cycle](make-your-own.md): two small files, step by step. If it's a standard cycle, please send it in.

Each entry identifies a behavior, its common G command, and its current KAIJU support.
The common command is a reference; the selected profile owns the actual binding.
FANUC / ISO pre-binds the FANUC entries.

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
| G12 | [Circular pocket milling, CW - Haas](mill/haas/circularPocketCw.md) | Recognised |
| G13 | [Circular pocket milling, CCW - Haas](mill/haas/circularPocketCcw.md) | Recognised |
| G47 | [Text engraving - Haas](mill/haas/engraving.md) | Recognised |
| G70 | [Bolt hole circle - Haas](mill/haas/boltCircle.md) | Simulated (G17, G90) |
| G71 | [Bolt hole arc - Haas](mill/haas/boltArc.md) | Simulated (G17, G90) |
| G72 | [Bolt holes along an angle - Haas](mill/haas/boltLine.md) | Simulated (G17, G90) |
| G73 | [High-speed peck drilling - Haas](mill/haas/chip_break_cycle_haas.md) | Simulated (G17, G90) |
| G83 | [Peck drilling - Haas](mill/haas/peck_cycle_haas.md) | Simulated (G17, G90) |
| G150 | [Pocket milling - Haas](mill/haas/pocket.md) | Recognised |
| G84.2 | [Rigid tapping - Hurco ISNC](mill/hurco/rigidTapping.md) | Recognised |
| G84.3 | [Left-hand rigid tapping - Hurco ISNC](mill/hurco/leftRigidTapping.md) | Recognised |
| G34 | [Bolt hole circle - Mitsubishi](mill/mitsubishi/bolt_circle_cycle_mitsubishi.md) | Simulated (G17, G90) |
| G35 | [Bolt holes along an angle - Mitsubishi](mill/mitsubishi/bolt_line_cycle_mitsubishi.md) | Simulated (G17, G90) |
| G36 | [Bolt hole arc - Mitsubishi](mill/mitsubishi/bolt_arc_cycle_mitsubishi.md) | Simulated (G17, G90) |
| G37.1 | [Holes in a grid - Mitsubishi](mill/mitsubishi/grid_cycle_mitsubishi.md) | Simulated (G17, G90) |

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
| G83 | [Face drilling - FANUC](lathe/fanuc/faceDrilling.md) | Recognised |
| G84 | [Face tapping - FANUC](lathe/fanuc/faceTapping.md) | Recognised |
| G85 | [Face boring - FANUC](lathe/fanuc/faceBoring.md) | Recognised |
| G87 | [Side drilling - FANUC](lathe/fanuc/sideDrilling.md) | Recognised |
| G88 | [Side tapping - FANUC](lathe/fanuc/sideTapping.md) | Recognised |
| G89 | [Side boring - FANUC](lathe/fanuc/sideBoring.md) | Recognised |
| G90 | [OD/ID turning, single pass - FANUC system A](lathe/fanuc/turning.md) | Recognised |
| G92 | [Threading, single pass - FANUC system A](lathe/fanuc/threading.md) | Recognised |
| G94 | [Facing, single pass - FANUC system A](lathe/fanuc/facing.md) | Recognised |
| G81 | [Drilling - Haas](lathe/haas/drilling.md) | Recognised |
| G82 | [Spot drilling - Haas](lathe/haas/spotDrilling.md) | Recognised |
| G86 | [Boring, spindle stop - Haas](lathe/haas/stopBoring.md) | Recognised |
| G89 | [Boring, dwell - Haas](lathe/haas/dwellBoring.md) | Recognised |

The entries marked *system A*, *Haas* and *Hurco* are bound by the machine presets only, and no preset binds the *Mitsubishi* ones yet. On a lathe, `G90`, `G92` and
`G94` are distance mode, coordinate setting and feed mode in G-code systems B and C.

