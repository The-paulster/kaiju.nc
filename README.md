<img src="media/kaiju-nc_banner_400.png" alt="KAIJU.NC banner" width="900">

# KAIJU.NC

KAIJU.NC is the world’s first kaiju-themed Visual Studio Code extension for numerical control programming.
Built for Fanuc-style G-code and macro-heavy machining, KAIJU.NC turns Visual Studio Code into a command center for G-code: understand the program, hunt down problems, dissect its motion, and push the machine to its limits.
Syntax highlighting, diagnostics, visualization, motion analysis, and macro inspection tools, all purpose-built for engineering beast-mode programs.

<p align="center">
  <img src="examples/vision_3d_playback.webp" alt="Camera orbiting the toolpath as KAIJU Vision plays a milling program at 1× speed" width="1000">
</p>

<p align="center">
  <img src="examples/vision_demo.webp" alt="Scrubbing through a G-code program in KAIJU Vision’s Dual View" width="1000">
</p>

# KAIJU Philosophy

KAIJU.NC is built for creating and finishing NC programs by hand, with a focus on parametric programs with loops and macro variables. It grew out of work where CAM software was a poor fit and I needed a better way to edit, inspect, and check the code as it changed. I couldn’t find a tool that brought those needs together, so KAIJU.NC exists to fill that gap. 

KAIJU.NC isn’t intended as a replacement for CAM. Instead by exposing loops, macro values, and toolpaths to the user, it makes errors easier to find and programs easier to optimize when working directly with NC code.

# KAIJU Tools

- Syntax and editor colours
- Vision — toolpath visualization
- Chronoblade — cycle time estimates
- Decomposition — program flow inspection
- Sense — contextual data and tooltips
- Macro Hunter — macro value tracking
- N Map — N blocks and the jumps between them
- KAIJU Coil — draws circles, arcs, helixes and spirals, and writes their code
- Alias — named macro variables
- Orphan Killer — unresolved and unused macros
- Alert — diagnostics and error detection
- Reconstructor — automatic formatting
- Rangefinder — selection tool
- Quick Toggles — block delete and common alerts, switched from the right-click menu
- Machines — choose the machine you're on from the bottom bar, start from presets for popular controls, set its codes like game keybindings, and share it with your shop
- KAIJU Settings — every setting explained, with live examples and pictures

For in-depth explanations of all the tools, including example code, open KAIJU Codex from **KAIJU Help & Settings** in the editor context menu, or from the Command Palette.

Some highlights as follows:

## Syntax Colouring

KAIJU.NC highlights common program elements

- Program numbers, such as `O1000`
- Block numbers, such as `N100`
- G-codes and M-codes
- Axis and address words, including `X`, `Y`, `Z`, `U`, `V`, `W`, `A`, `B`, `C`, `I`, `J`, `K`, `R`, `F`, `S`, `T`, `H`, `L`, `P`, `Q`
- Macro variables, such as `#100`, `#500`, and named-style macro references
- Macro logic keywords, including `IF`, `THEN`, `WHILE`, `DO`, `END`, `GOTO`
- Math and comparison operators, including `EQ`, `NE`, `GT`, `GE`, `LT`, `LE`, `SIN`, `COS`, `SQRT`, `ABS`, `ROUND`, `FIX`, `FUP`
- Gutter markers that show which tool is active in each section of the program

<img src="examples/highlight_example.png" alt="KAIJU.NC syntax highlighting example" width="600">

## Vision

A loop may contain one motion line and produce dozens of passes. Vision shows those executed paths, with tool colours, direction, depth, and motion details you can inspect. Play it at 1× in 3D, as above, or scrub through the program in Dual View. Lathe programs are drawn in their own Z-X plane.

<p align="center">
  <img src="examples/kaiju_vision_example.png" alt="Vision showing a lathe profile and its rapid travel" width="1000">
</p>

<p align="center">
  <img src="examples/Complex_vision_example.png" alt="Vision drawing a dense milling program with spiral pockets and its rapid moves" width="1000">
</p>

## Sense and Macro Hunter

Hover a macro or motion word with Sense and step through a loop. Macro Hunter follows the same pass and shows the resolved variables. Here, `#112` sets the groove radius to 6, 9 and 12 mm across three passes.

<p align="center">
  <img src="examples/macrohunter_demo.webp" alt="Sense and Macro Hunter show the same loop pass as macro #112 changes from 6 to 9 to 12" width="1000">
</p>

Every move gets a card: start, end and change, path length, time, angles, feed and spindle. On a lathe that includes feed per rev and the RPM range constant surface speed uses.

<p align="center">
  <img src="examples/kaiju_sense_example.png" alt="Sense card for a lathe chamfer move with its taper, time, feed per rev and RPM range" width="560">
  <img src="examples/kaiju_sense_example_2.png" alt="Sense card for macro #120 with its resolved value and source line" width="370">
</p>

## N Map

N Map draws a program's N blocks and the jumps between them: GOTOs, loops and subprogram calls, with how many times each one ran. Blocks that never ran are greyed out.

<p align="center">
  <img src="examples/nmap_example.png" alt="N Map showing a three-part loop, a subprogram called three times and a block that never ran" width="900">
</p>

## KAIJU Coil

Coil draws a circle, arc, helix or spiral at the caret and writes its code. Type the values or drag the drawing; it checks the result against the lines around it before anything is written.

<p align="center">
  <img src="examples/coil_example.png" alt="KAIJU Coil drawing a helix beside the program, with its values, notes and code" width="880">
</p>

## Reconstructor

Reconstructor tidies a program: upper-case codes, spacing, decimals, tool numbers and loop indentation. It changes how the code looks, not what it does.

<p align="center">
  <img src="examples/reconstructor_before_after.png" alt="An untidy lowercase program before Reconstructor and the tidied program after it" width="1000">
</p>

## Your machine

KAIJU checks, draws and times every program as the machine you're on, named in the bottom bar. Click it to switch.

- **Start from a preset** for FANUC, Haas NGC, Hurco (ISNC) or DN Solutions Lynx, or for a Mitsubishi, Mazak, Syntec, Centroid, Mach4 or Fagor lathe, then give it your own name.
- **Set its codes like game keybindings**: which G and M words switch each function on your control.
- **Add safety limits** on the Safety tab, such as the tool change Z range, maximum cutting feed and spindle RPM. Alert warns when a program goes past them.
- **Share it with your shop** as one `.kaiju-machine.json` file, or put machine files in `.kaiju/machines` in a shared workspace.

The KAIJU Codex page *Your machine* covers presets, bindings and sharing in full.

## Help KAIJU work with your machine

KAIJU is made for Fanuc-style controls, but controls differ, even between models from the same maker. Support for more of them is added when someone with the machine can help check it.

If yours does something KAIJU doesn't know, or gets wrong, please [tell us what you need it to do](https://github.com/The-paulster/kaiju.nc/issues/new?template=machine.yml). These help most:

- **The control's maker and model**, such as FANUC 0i-MF or Mitsubishi M730, and whether it's a mill or a lathe
- **A short sample program**, and what the machine does with it
- **What the manual says**: its name or number and the section, with the few lines that matter. Please don't upload whole manuals.

If you made a canned cycle that's in your control's manual, please [send it in](https://github.com/The-paulster/kaiju.nc/issues/new?template=cycle.yml), so it can be built in for everyone. The KAIJU Codex page *Make your own canned cycle* shows how to make one.

Issues are public, so take out customer names, part numbers and anything else you shouldn't share.

## Supported File Types

Supports common NC and G-code file extensions
.nc, .nd, .cnc, .tap, .gcode, .gco, .gc, .ngc, .ncc, .eia, .iso, .min, .mpf, .spf, .dnc, .sub

## Important Safety Note

This extension provides editor assistance only. It does not simulate toolpaths, verify machine state, check collisions, validate setup safety, or guarantee that a CNC program is safe to run.

Always verify CNC programs using proper simulation, machine checks, dry runs, and your shop's approved procedures before running code on a machine.

## License

MIT
