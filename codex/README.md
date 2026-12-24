<img src="../media/kaiju-nc_banner_400.png" alt="KAIJU.NC banner" width="900">

# KAIJU Codex

## Examples

Click a program to open it in the editor. Each example includes comments explaining what to try, which settings to use, and what to look for.

- [Reconstructor](../examples/01-reconstructor.nc) - Try formatting untidy code.
- [Diagnostics and Orphan Killer](../examples/02-diagnostics-and-orphan-killer.nc) - Find errors and follow the suggested fixes.
- [Syntax gallery](../examples/03-syntax-gallery.nc) - Explore comments, addresses, expressions, and control-flow highlighting.
- [Vision and Chronoblade](../examples/04-vision-and-chronoblade.nc) - Inspect a rounded plate, repeated depth passes, and cycle-time estimates.
- [C axis and polar interpolation](../examples/05-c-axis-and-polar.nc) - Inspect full turns, a spiral, retained angles, and a polar face path.
- [Macros, Sense, Macro Hunter, and Alias](../examples/06-macros-sense-hunter-and-alias.nc) - Try readable macro names, hovers, and loop-occurrence histories.
- [Showcase](../examples/07-showcase.nc) - View a complete three-tool plate program with changing macro loops in Vision Trace and Play.
- [Safety alerts](../examples/08-safety-alerts.nc) - See each machine safety warning. This example brings its own machine, so yours stays as it is.

## Tools

- [Vision — inspect toolpaths, loops, and playback](vision.md)
- [Chronoblade — estimate cycle time and compare program sections](chronoblade.md)
- [Decomposition — expand the executed path into readable G-code](decomposition.md)
- [Sense — inspect motion, macros, and modal state at the cursor](sense.md)
- [Macro Hunter — follow macro values through loop occurrences](macro-hunter.md)
- [Coil — draw circles, arcs, helixes and spirals, and write their code](coil.md)
- [N Map — see N blocks, jumps and loops at a glance](n-map.md)
- [Alias — toggle between numbered macros and readable names](alias.md)
- [Orphan Killer — find undefined uses and unused definitions](orphan-killer.md)
- [Alerts — inspect suspicious code and static diagnostics](alerts.md)
- [Safety alerts — check tool changes, cutting feed, and spindle commands](safety.md)
- [Syntax and editor colours — identify G-code token types](syntax.md)
- [Reconstructor — format G-code presentation](reconstructor.md)
- [Rangefinder — select tool and N-label ranges](rangefinder.md)
- [Quick Toggles — block delete and alerts, from the right-click menu](quick-toggles.md)
- [Your machine — the current machine, presets and sharing machines](machine-mode.md)
- **KAIJU: Settings** — every setting explained, with live examples and pictures (Command Palette, or right-click **KAIJU Help & Settings**)

## Canned cycles

- [Canned cycles](canned-cycles/README.md) - Common G commands, behavior, bindings, and implementation status.
- [Pictures of every style](canned-cycles/library/README.md) - How each kind of cycle moves, and the makers known to use it.
- [Make your own canned cycle](canned-cycles/make-your-own.md) - Build one step by step, and send it in if it's a standard one.

## Advanced

- [C axis and mill-turn — live tools, cylindrical interpolation and the current mode](mill-turn.md)
- [Subprograms and macro calls — how M98, G65 and G66 are followed, and system variables](subprograms.md)
- [Probing — stand-ins for probing cycles, and G31 with a simulated touch](subprograms.md#probing)
- [Conditionals and branches — understand executed IF / THEN / ELSE paths](conditionals.md)
