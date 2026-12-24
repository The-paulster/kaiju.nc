# Canned cycle Codex

[Back to KAIJU Codex](../README.md)

- [Pictures of every style](library/README.md): 193 kinds of canned cycle, how each one moves, and the makers known to use it.
- [Make your own cycle](make-your-own.md): two small files, step by step. If it's a standard cycle, please send it in.

Each entry identifies a behavior, its common G command, and its current KAIJU support.
The common command is a reference; the selected profile owns the actual binding.
FANUC / ISO pre-binds the FANUC entries.

**Simulated** on a lathe cycle means Vision draws every move, with `U` and `W` or `X` and `Z`, outside and inside, and
Chronoblade times it. **Recognised** means KAIJU knows the block is a cycle, so its words are never drawn as a
move, but the cycle itself isn't simulated: Vision shows an orange *Recognised, not
simulated* marker, Chronoblade counts its time as unknown, and Alert adds an information note.
**Simulated (G17, G90)** means Vision draws every move of the cycle (positioning, pecks,
dwells and retracts) and Chronoblade times it, for absolute (G90) cycles in the XY plane.
**Depth marker only** means a schematic depth line, without individual passes or cycle time;
Chronoblade counts these operations as unknown time.
**Not supported** means KAIJU doesn't have the cycle yet. Its page says why, and what you see instead.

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
| G70 | [Finishing - FANUC](lathe/fanuc/finishing.md) | Simulated |
| G71 | [OD/ID roughing, two-block - FANUC](lathe/fanuc/roughingTwoBlock.md) | Simulated |
| G72 | [Facing roughing, two-block - FANUC](lathe/fanuc/facingTwoBlock.md) | Simulated |
| G73 | [Pattern roughing, two-block - FANUC](lathe/fanuc/patternTwoBlock.md) | Simulated |
| G74 | [Face peck drilling / grooving, two-block - FANUC](lathe/fanuc/faceGroovingTwoBlock.md) | Simulated |
| G75 | [OD/ID peck grooving, two-block - FANUC](lathe/fanuc/groovingTwoBlock.md) | Simulated |
| G76 | [Threading, two-block - FANUC](lathe/fanuc/threadingTwoBlock.md) | Simulated |
| G83 | [Face drilling - FANUC](lathe/fanuc/faceDrilling.md) | Simulated |
| G83.6 | [Face drilling, out after each peck - FANUC](lathe/fanuc/face_peck_cycle_fanuc.md) | Simulated |
| G84 | [Face tapping - FANUC](lathe/fanuc/faceTapping.md) | Simulated |
| G85 | [Face boring - FANUC](lathe/fanuc/faceBoring.md) | Simulated |
| G87 | [Side drilling - FANUC](lathe/fanuc/sideDrilling.md) | Simulated |
| G87.6 | [Side drilling, out after each peck - FANUC](lathe/fanuc/side_peck_cycle_fanuc.md) | Simulated |
| G88 | [Side tapping - FANUC](lathe/fanuc/sideTapping.md) | Simulated |
| G89 | [Side boring - FANUC](lathe/fanuc/sideBoring.md) | Simulated |
| G90 | [OD/ID turning, single pass - FANUC system A](lathe/fanuc/turning.md) | Simulated |
| G92 | [Threading, single pass - FANUC system A](lathe/fanuc/threading.md) | Simulated |
| G94 | [Facing, single pass - FANUC system A](lathe/fanuc/facing.md) | Simulated |
| G71 | [OD/ID roughing - Centroid](lathe/centroid/rough_cycle_centroid.md) | Simulated |
| G72 | [Facing roughing - Centroid](lathe/centroid/face_rough_cycle_centroid.md) | Simulated |
| G73 | [Pattern roughing - Centroid](lathe/centroid/repeat_shape_cycle_centroid.md) | Simulated |
| G74 | [Pecking or grooving into the face - Centroid](lathe/centroid/face_groove_cycle_centroid.md) | Simulated |
| G75 | [Pecking or grooving into the side - Centroid](lathe/centroid/groove_cycle_centroid.md) | Simulated |
| G76 | [Threading in passes - Centroid](lathe/centroid/thread_passes_cycle_centroid.md) | Simulated |
| G83 | [Face drilling, out after each peck - Centroid](lathe/centroid/face_peck_cycle_centroid.md) | Simulated |
| G84 | [Face tapping - Centroid](lathe/centroid/face_tap_cycle_centroid.md) | Simulated |
| G85 | [Face boring, out at the feed - Centroid](lathe/centroid/face_bore_cycle_centroid.md) | Simulated |
| G90 | [OD/ID turning, one pass - Centroid](lathe/centroid/turn_cycle_centroid.md) | Simulated |
| G94 | [Facing, one pass - Centroid](lathe/centroid/face_cycle_centroid.md) | Simulated |
| G76 | [Pecking or grooving into the face - EMCO](lathe/emco/face_groove_cycle_emco.md) | Simulated |
| G77 | [Pecking or grooving into the side - EMCO](lathe/emco/groove_cycle_emco.md) | Simulated |
| G60 | [Holes in the face with a live tool, drilled or tapped - Fagor](lathe/fagor/face_drill_tap_cycle_fagor.md) | Simulated |
| G61 | [Holes in the side with a live tool, drilled or tapped - Fagor](lathe/fagor/side_drill_tap_cycle_fagor.md) | Simulated |
| G62 | [Slots along Z in the side with a live tool - Fagor](lathe/fagor/side_slot_cycle_fagor.md) | Simulated |
| G63 | [Slots along X in the face with a live tool - Fagor](lathe/fagor/face_slot_cycle_fagor.md) | Simulated |
| G66 | [Roughing by repeating the shape - Fagor](lathe/fagor/repeat_shape_cycle_fagor.md) | Not supported |
| G68 | [Roughing along Z, to a shape - Fagor](lathe/fagor/rough_cycle_fagor.md) | Not supported |
| G69 | [Roughing along X, to a shape - Fagor](lathe/fagor/face_rough_cycle_fagor.md) | Not supported |
| G81 | [Roughing up to a slope or shoulder along Z - Fagor](lathe/fagor/corner_rough_cycle_fagor.md) | Simulated |
| G82 | [Roughing up to a slope or shoulder along X - Fagor](lathe/fagor/corner_face_cycle_fagor.md) | Simulated |
| G83 | [Drilling or tapping on the center line - Fagor](lathe/fagor/center_drill_tap_cycle_fagor.md) | Simulated |
| G84 | [Roughing up to an arc along Z - Fagor](lathe/fagor/arc_rough_cycle_fagor.md) | Simulated |
| G85 | [Roughing up to an arc along X - Fagor](lathe/fagor/arc_face_cycle_fagor.md) | Simulated |
| G86 | [Threading along Z in passes - Fagor](lathe/fagor/thread_cycle_fagor.md) | Simulated |
| G87 | [Threading the face in passes - Fagor](lathe/fagor/face_thread_cycle_fagor.md) | Simulated |
| G88 | [Grooving into the side - Fagor](lathe/fagor/groove_cycle_fagor.md) | Simulated |
| G89 | [Grooving into the face - Fagor](lathe/fagor/face_groove_cycle_fagor.md) | Simulated |
| G76 | [Threading in passes - grblHAL](lathe/grblhal/thread_passes_cycle_grblhal.md) | Simulated |
| G71 | [OD/ID roughing - Haas](lathe/haas/rough_cycle_haas.md) | Simulated |
| G72 | [Facing roughing - Haas](lathe/haas/face_rough_cycle_haas.md) | Simulated |
| G73 | [Pattern roughing - Haas](lathe/haas/repeat_shape_cycle_haas.md) | Simulated |
| G74 | [Face peck drilling / grooving - Haas](lathe/haas/face_groove_cycle_haas.md) | Simulated |
| G75 | [OD/ID peck grooving - Haas](lathe/haas/groove_cycle_haas.md) | Simulated |
| G76 | [Threading in passes - Haas](lathe/haas/thread_passes_cycle_haas.md) | Simulated |
| G77 | [Milling flats while the part turns - Haas](lathe/haas/flats_cycle_haas.md) | Not supported |
| G81 | [Drilling - Haas](lathe/haas/drilling.md) | Simulated |
| G82 | [Spot drilling - Haas](lathe/haas/spotDrilling.md) | Simulated |
| G83 | [Face peck drilling - Haas](lathe/haas/face_peck_cycle_haas.md) | Simulated |
| G84 | [Face tapping - Haas](lathe/haas/face_tap_cycle_haas.md) | Simulated |
| G85 | [Face boring - Haas](lathe/haas/face_bore_cycle_haas.md) | Simulated |
| G86 | [Boring, spindle stop - Haas](lathe/haas/stopBoring.md) | Simulated |
| G87 | [Face boring, out by hand - Haas](lathe/haas/face_manual_bore_cycle_haas.md) | Simulated |
| G88 | [Face boring, dwell, out by hand - Haas](lathe/haas/face_dwell_manual_bore_cycle_haas.md) | Simulated |
| G89 | [Boring, dwell - Haas](lathe/haas/dwellBoring.md) | Simulated |
| G90 | [OD/ID turning, single pass - Haas](lathe/haas/turn_cycle_haas.md) | Simulated |
| G92 | [Threading, single pass - Haas](lathe/haas/thread_cycle_haas.md) | Simulated |
| G94 | [Facing, single pass - Haas](lathe/haas/face_cycle_haas.md) | Simulated |
| G95 | [Face tapping, live tool - Haas](lathe/haas/face_live_tap_cycle_haas.md) | Simulated |
| G156 | [Broaching - Haas](lathe/haas/broach_cycle_haas.md) | Simulated |
| G184 | [Face tapping, left hand - Haas](lathe/haas/face_left_tap_cycle_haas.md) | Simulated |
| G186 | [Face tapping, live tool, left hand - Haas](lathe/haas/face_live_left_tap_cycle_haas.md) | Simulated |
| G195 | [Side tapping, live tool - Haas](lathe/haas/side_tap_cycle_haas.md) | Simulated |
| G196 | [Side tapping, live tool, left hand - Haas](lathe/haas/side_left_tap_cycle_haas.md) | Simulated |
| G241 | [Side drilling - Haas](lathe/haas/side_drill_cycle_haas.md) | Simulated |
| G242 | [Side spot drilling - Haas](lathe/haas/side_spot_cycle_haas.md) | Simulated |
| G243 | [Side peck drilling - Haas](lathe/haas/side_peck_cycle_haas.md) | Simulated |
| G245 | [Side boring - Haas](lathe/haas/side_bore_cycle_haas.md) | Simulated |
| G246 | [Side boring, spindle stop - Haas](lathe/haas/side_stop_bore_cycle_haas.md) | Simulated |
| G247 | [Side boring, out by hand - Haas](lathe/haas/side_manual_bore_cycle_haas.md) | Simulated |
| G248 | [Side boring, dwell, out by hand - Haas](lathe/haas/side_dwell_manual_bore_cycle_haas.md) | Simulated |
| G249 | [Side boring, dwell - Haas](lathe/haas/side_dwell_bore_cycle_haas.md) | Simulated |
| G70 | [Finishing in steps - LinuxCNC](lathe/linuxcnc/finish_cycle_linuxcnc.md) | Not supported |
| G71 | [Roughing along Z, to a shape - LinuxCNC](lathe/linuxcnc/rough_cycle_linuxcnc.md) | Not supported |
| G72 | [Roughing along X, to a shape - LinuxCNC](lathe/linuxcnc/face_rough_cycle_linuxcnc.md) | Not supported |
| G76 | [Threading in passes - LinuxCNC](lathe/linuxcnc/thread_passes_cycle_linuxcnc.md) | Simulated |
| G76 | [Threading in passes - Mach4](lathe/mach4/thread_passes_cycle_mach4.md) | Simulated |
| G83 | [Face drilling, out after each peck - Mach4](lathe/mach4/face_drill_cycle_mach4.md) | Simulated |
| G84 | [Face tapping - Mach4](lathe/mach4/face_tap_cycle_mach4.md) | Simulated |
| G85 | [Face boring, out at twice the feed - Mach4](lathe/mach4/face_bore_cycle_mach4.md) | Simulated |
| G87 | [Side drilling, out after each peck - Mach4](lathe/mach4/side_drill_cycle_mach4.md) | Simulated |
| G88 | [Side tapping - Mach4](lathe/mach4/side_tap_cycle_mach4.md) | Simulated |
| G89 | [Side boring, out at twice the feed - Mach4](lathe/mach4/side_bore_cycle_mach4.md) | Simulated |
| G71 | [Roughing along Z, to a shape - Mazak](lathe/mazak/rough_cycle_mazak.md) | Simulated |
| G72 | [Roughing along X, to a shape - Mazak](lathe/mazak/face_rough_cycle_mazak.md) | Simulated |
| G74 | [Pecking into the face - Mazak](lathe/mazak/face_groove_cycle_mazak.md) | Simulated |
| G75 | [Pecking a groove into the side - Mazak](lathe/mazak/groove_cycle_mazak.md) | Simulated |
| G76 | [Threading in passes - Mazak](lathe/mazak/thread_passes_cycle_mazak.md) | Simulated |
| G83 | [Face drilling - Mazak](lathe/mazak/face_drill_cycle_mazak.md) | Simulated |
| G83 | [Face drilling, out after each peck - Mazak](lathe/mazak/face_peck_cycle_mazak.md) | Simulated |
| G84 | [Face tapping - Mazak](lathe/mazak/face_tap_cycle_mazak.md) | Simulated |
| G84.2 | [Face tapping, tap and feed locked together - Mazak](lathe/mazak/face_sync_tap_cycle_mazak.md) | Simulated |
| G85 | [Face boring - Mazak](lathe/mazak/face_bore_cycle_mazak.md) | Simulated |
| G87 | [Side drilling - Mazak](lathe/mazak/side_drill_cycle_mazak.md) | Simulated |
| G87 | [Side drilling, out after each peck - Mazak](lathe/mazak/side_peck_cycle_mazak.md) | Simulated |
| G88 | [Side tapping - Mazak](lathe/mazak/side_tap_cycle_mazak.md) | Simulated |
| G88.2 | [Side tapping, tap and feed locked together - Mazak](lathe/mazak/side_sync_tap_cycle_mazak.md) | Simulated |
| G89 | [Side boring - Mazak](lathe/mazak/side_bore_cycle_mazak.md) | Simulated |
| G90 | [Turning, one box - Mazak](lathe/mazak/turn_cycle_mazak.md) | Simulated |
| G92 | [Threading, one pass - Mazak](lathe/mazak/thread_cycle_mazak.md) | Simulated |
| G94 | [Facing, one box - Mazak](lathe/mazak/face_cycle_mazak.md) | Simulated |
| G71 | [Roughing along Z, to a shape - Mitsubishi](lathe/mitsubishi/rough_cycle_mitsubishi.md) | Simulated |
| G72 | [Roughing along X, to a shape - Mitsubishi](lathe/mitsubishi/face_rough_cycle_mitsubishi.md) | Simulated |
| G73 | [Roughing by repeating the shape - Mitsubishi](lathe/mitsubishi/repeat_shape_cycle_mitsubishi.md) | Simulated |
| G74 | [Pecking into the face - Mitsubishi](lathe/mitsubishi/face_groove_cycle_mitsubishi.md) | Simulated |
| G75 | [Pecking a groove into the side - Mitsubishi](lathe/mitsubishi/groove_cycle_mitsubishi.md) | Simulated |
| G76 | [Threading in passes, two lines - Mitsubishi](lathe/mitsubishi/thread_passes_cycle_mitsubishi.md) | Simulated |
| G76 | [Threading in passes, special one-line format - Mitsubishi](lathe/mitsubishi/thread_passes_one_line_cycle_mitsubishi.md) | Simulated |
| G76.1 | [Threads at once from several turrets, one-line format - Mitsubishi](lathe/mitsubishi/thread_two_tools_cycle_mitsubishi.md) | Simulated |
| G76.2 | [One thread, two turrets by turns - Mitsubishi](lathe/mitsubishi/thread_by_turns_cycle_mitsubishi.md) | Not supported |
| G81 | [Drilling, special format - Mitsubishi](lathe/mitsubishi/face_plain_drill_cycle_mitsubishi.md) | Simulated |
| G82 | [Drilling with a wait at the bottom, special format - Mitsubishi](lathe/mitsubishi/face_spot_cycle_mitsubishi.md) | Simulated |
| G83 | [Face drilling - Mitsubishi](lathe/mitsubishi/face_drill_cycle_mitsubishi.md) | Simulated |
| G83 | [Drilling, out after each peck, special format - Mitsubishi](lathe/mitsubishi/face_peck_cycle_mitsubishi.md) | Simulated |
| G83.1 | [Step drilling with a wait after every peck, special format - Mitsubishi](lathe/mitsubishi/face_step_drill_cycle_mitsubishi.md) | Simulated |
| G83.2 | [Face deep drilling, out after each peck - Mitsubishi](lathe/mitsubishi/face_deep_drill_cycle_mitsubishi.md) | Simulated |
| G83.2 | [Side deep drilling, out after each peck - Mitsubishi](lathe/mitsubishi/side_deep_drill_cycle_mitsubishi.md) | Simulated |
| G84 | [Face tapping, out after each peck - Mitsubishi](lathe/mitsubishi/face_deep_tap_cycle_mitsubishi.md) | Simulated |
| G84 | [Tapping, special format - Mitsubishi](lathe/mitsubishi/face_mill_tap_cycle_mitsubishi.md) | Simulated |
| G84 | [Face tapping - Mitsubishi](lathe/mitsubishi/face_tap_cycle_mitsubishi.md) | Simulated |
| G84.1 | [Face tapping, left hand - Mitsubishi](lathe/mitsubishi/face_left_tap_cycle_mitsubishi.md) | Simulated |
| G84.2 | [Tapping, tap and feed locked together, special format - Mitsubishi](lathe/mitsubishi/face_sync_tap_cycle_mitsubishi.md) | Simulated |
| G85 | [Face boring - Mitsubishi](lathe/mitsubishi/face_bore_cycle_mitsubishi.md) | Simulated |
| G85 | [Boring, out at the same feed, special format - Mitsubishi](lathe/mitsubishi/face_feed_bore_cycle_mitsubishi.md) | Simulated |
| G87 | [Side drilling - Mitsubishi](lathe/mitsubishi/side_drill_cycle_mitsubishi.md) | Simulated |
| G88 | [Side tapping, out after each peck - Mitsubishi](lathe/mitsubishi/side_deep_tap_cycle_mitsubishi.md) | Simulated |
| G88 | [Side tapping - Mitsubishi](lathe/mitsubishi/side_tap_cycle_mitsubishi.md) | Simulated |
| G88.1 | [Side tapping, left hand - Mitsubishi](lathe/mitsubishi/side_left_tap_cycle_mitsubishi.md) | Simulated |
| G89 | [Boring with a wait, out at the same feed, special format - Mitsubishi](lathe/mitsubishi/face_dwell_bore_cycle_mitsubishi.md) | Simulated |
| G89 | [Side boring - Mitsubishi](lathe/mitsubishi/side_bore_cycle_mitsubishi.md) | Simulated |
| G90 | [Turning, one box - Mitsubishi](lathe/mitsubishi/turn_cycle_mitsubishi.md) | Simulated |
| G92 | [Threading, one pass - Mitsubishi](lathe/mitsubishi/thread_cycle_mitsubishi.md) | Simulated |
| G94 | [Facing, one box - Mitsubishi](lathe/mitsubishi/face_cycle_mitsubishi.md) | Simulated |
| G185 | [Chamfering the edge of a hole in the side - Mitsubishi](lathe/mitsubishi/hole_chamfer_cycle_mitsubishi.md) | Not supported |
| G187 | [Thread milling - Mitsubishi](lathe/mitsubishi/thread_mill_cycle_mitsubishi.md) | Not supported |
| All | [Canned cycles - NUM](lathe/num/num_cycles.md) | Not supported |
| G76 | [Threading in passes, one or more starts - Syntec](lathe/syntec/thread_passes_cycle_syntec.md) | Simulated |
| G92 | [Threading, one pass, one or more starts - Syntec](lathe/syntec/thread_cycle_syntec.md) | Simulated |

FANUC / ISO binds the FANUC entries, except the ones marked *system A* and *out after each peck*. The others are bound by the machine presets, or by you on the machine page's **Cycles** tab. On a lathe, `G90`, `G92` and
`G94` are distance mode, coordinate setting and feed mode in G-code systems B and C.

