<img src="media/kaiju-nc_banner_400.png" alt="KAIJU.NC banner" width="900">

# KAIJU.NC

KAIJU.NC is the world’s first kaiju-themed Visual Studio Code extension for numerical control programming.
Built for Fanuc-style G-code and macro-heavy machining, KAIJU.NC turns Visual Studio Code into a command center for G-code: understand the program, hunt down problems, dissect its motion, and push the machine to its limits.
Syntax highlighting, diagnostics, visualization, motion analysis, and macro inspection tools, all purpose-built for engineering beast-mode programs.

<p align="center">
  <img src="examples/vision_demo.gif" alt="KAIJU Vision Demo" width="1000">
</p>

# KAIJU Philosophy

KAIJU.NC is built for creating and finishing NC programs by hand, with a focus on parametric programs with loops and macro variables. It grew out of work where CAM software was a poor fit and I needed a better way to edit, inspect, and check the code as it changed. I couldn’t find a tool that brought those needs together, so I built KAIJU.NC. 

KAIJU.NC isn’t intended as a replacement for CAM. Instead by exposing loops, macro values, and toolpaths to the user, it makes errors easier to find and programs easier to optimize when working directly with NC code.

# KAIJU Tools

- Syntax and editor colours
- Vision — toolpath visualization
- Chronoblade — cycle time estimates
- Decomposition — program flow inspection
- Sense — contextual data and tooltips
- Macro Hunter — macro value tracking
- N Map — N blocks and the jumps between them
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

A loop may contain one motion line and produce dozens of passes. Vision shows those executed paths, with tool colours, direction, depth, and motion details you can inspect. Switch to Dual View or step through playback to see how the shape builds.

<p align="center">
  <img src="examples/kaiju_vision_example.png" alt="Vision Demo 2" width="1000">
</p>

<p align="center">
  <img src="examples/Complex_vision_example.png" alt="Vision toolpath example" width="1000">
</p>

## Macro Hunter

Pick a line inside a loop and see every time it executes, with the macro values resolved for each occurrence. Follow one variable from pass to pass, or pin the line while you investigate the rest of the program.

<p align="center">
  <img src="examples/macrohunter_demo.gif" alt="Macro Hunter Demo" width="1000">
</p>

## Sense

Hover over a macro or motion line to see its value and context where you’re working. The cursor status follows the active modal state, so you can check what applies at a particular line without tracing back through the file yourself.

<p align="center">
  <img src="examples/kaiju_sense_example.png" alt="KAIJU Sense motion hover" width="300">
</p>

<p align="center">
  <img src="examples/kaiju_sense_example_2.png" alt="KAIJU Sense macro hover" width="300">
</p>

## Help KAIJU work with your machine

KAIJU is made for Fanuc-style controls, but controls differ, even between models from the same maker. Support for more of them is added when someone with the machine can help check it.

If yours does something KAIJU doesn't know, or gets wrong, please [tell us about it](https://github.com/The-paulster/kaiju.nc/issues/new?template=machine.yml). These help most:

- **The control's maker and model**, such as FANUC 0i-MF or Mitsubishi M730, and whether it's a mill or a lathe
- **A short sample program**, and what the machine does with it
- **What the manual says**: its name or number and the section, with the few lines that matter. Please don't upload whole manuals.
- **Your KAIJU machine**, if you've set one up: run **KAIJU: Copy the Current Machine as Text** from the Command Palette and paste it

Issues are public, so take out customer names, part numbers and anything else you shouldn't share.

## Supported File Types

Supports common NC and G-code file extensions
.nc, .nd, .cnc, .tap, .gcode, .gco, .gc, .ngc, .ncc, .eia, .iso, .min, .mpf, .spf, .dnc, .sub

## Important Safety Note

This extension provides editor assistance only. It does not simulate toolpaths, verify machine state, check collisions, validate setup safety, or guarantee that a CNC program is safe to run.

Always verify CNC programs using proper simulation, machine checks, dry runs, and your shop's approved procedures before running code on a machine.

## Development checks

Run `npm ci` and `npm test` with Node.js 24 to run the regression suite locally.
GitHub Actions runs the tests and checks JavaScript syntax on Windows and Linux
for every push and pull request. The workflow can also be run manually from the
repository's Actions tab. Results appear in Actions and on pull requests.

`npm run test:examples` checks all shipped example programs against reviewed
alert and motion expectations. `npm run test:integration` opens them in an
isolated VS Code Extension Development Host and checks real diagnostics, report
commands, and Vision rendering/playback. See [Testing](documentation/testing.md)
for setup, expected results, and verification limits.

The suite checks shared G-code interpretation, feature behavior, and generated
webview script compilation using a mocked VS Code API. The separate integration
suite adds real extension and browser checks; visual review still matters for
layout and interactions outside that suite. These checks do not validate
execution on a CNC controller.

## License

MIT
