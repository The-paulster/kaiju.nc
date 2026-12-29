# Changelog

All notable changes to the "KAIJU.NC" extension will be documented in this file.

## [Unreleased]

- **`F` and `G01`/`G02`/`G03` are now the same yellow, `#F4C300`.** They come in pairs, but `F` was a paler yellow. Cutting paths in Vision, Coil's marks and the canned cycle pictures use it too.

- **New alert: feed per revolution with the spindle stopped.** `M05` and then `G99 G01 Z-20. F0.2` leaves the axis waiting, often without an alarm. It is on by default, and covers threads and lathe cycles. Moves in feed per minute, such as a bar pull, aren't marked. Turn it off with `kaijuNC.alerts.stoppedFeed.enabled`.
  - Chronoblade, Vision and the hover say such a move has no known time. They used the speed from before the stop.

- **Polar interpolation starts from the C angle where it is switched on.** `G0 X60. C30.` and then `G12.1` turns the whole shape by 30° in Vision, as FANUC, Mitsubishi and Mazak controls cut it. It was always drawn at C0, so the same pocket at four angles was four pockets on top of each other. Lengths, times and coordinates are the same as before.

- **Motion engine accuracy, transforms, dogleg rapids, and 5-axis / tilted planes.**
  - Mill coordinate transforms (`G68`/`G69` rotation, `G51`/`G50` scaling, `G51.1`/`G50.1` mirror image with `G2`/`G3` and `G41`/`G42` reversal, and `G16`/`G15` polar coordinates) are now applied directly to toolpath geometry and arcs.
  - 5-axis mill kinematics (`rotaryAxes`, `G43.4`/`G43.5` TCP) and FANUC tilted working planes (`G68.2` forms P0–P4, `G68.4` composition, `G53.1`/`G53.6` orientation) project moves into 3D Vision space and track the tool axis. The part stays still, and Vision draws the tool going around it as a table or head turns, with a line for the way the tool points.
  - **Set these on the machine page** (**Machine** tab): **Rotary axes (mill)**, **Scaling steps (G51)** and, under **Timing**, **G0 path**. `P2000` in `G51` is 2 or 0.02 depending on the control; until you choose, KAIJU reads steps of 0.00001 and says so. The Haas mill preset is set. A Haas mill you added earlier needs it set by hand.
  - Independent-axis ("dogleg") rapids (`rapidPath: "independent"`) draw bend points in Vision and use slowest-axis timing in Chronoblade.
  - Arc distances and fixed-RPM/per-minute times use exact planar/helical arc lengths, CSS arc feed-per-revolution timing uses 256-step Simpson integration independent of sampling, and `G13.1`/`G113` polar cancel keeps the slide and C axis at their actual physical position.

- **KAIJU says when it can't read part of a line.** Vision, Chronoblade and Sense now note an unclosed bracket (`Z[-20.`), a letter O typed for a zero (`Z-2O.`), full-width characters (`Ｇ０１`) and a `B` axis move on a lathe. A G-code your machine doesn't have, such as `G12 I10.`, is marked and counted as unknown time, also without an axis on the line. Alert names the letter O; it only asked for a decimal point.

- **Vision has a new, quieter look.** The controls are one thin row, and View, Offsets and Macro open as compact panels, one at a time, that leave the drawing most of its height. Each tool has a box in its color: click it to hide the tool, double-click it to show only that one. Work frames your program doesn't use are folded away. The mouse pointer is an arrow, so nodes are easier to pick.

- **Vision's drawing is easier to read.** Labels no longer cover each other, and dots and arrows make room for the path where points crowd together. Work coordinate numbers sit on a small plate, so no path runs through them.

- **Point at any move in Vision** to see its line, tool, speed, length and time. **Measure** gives the distance between the ends of two moves. **Color by Depth** in the View panel shows how deep each cut is, with a key.

- **Vision playback shows the tool.** A strip above the scrubber shows which tool runs when; click one to go to its start. Each code line has a bar in its tool's color, and the current line names the tool.

- **Vision is much faster with large programs.** With 60,000 lines, zooming and opening Dual View are about 10 times faster. A report of 20,000 lines opens in about a third less time. Pointing at a crowded node no longer freezes the view.

- **Drilling, turning and rotary moves are drawn and timed as what they are.** Some were read as rapid moves through the part, so times and Vision can differ from 0.9.8.
  - Haas `G12`/`G13`, `G47` and `G150`, and Hurco `G84.2`/`G84.3`, are recognised by those presets but not simulated. `G68.2` is recognised as a tilted plane.
  - A machine you added from a preset earlier keeps its old codes. Add it again, or set the codes on the machine page's Cycles tab.
  - A cut that turns A, B or C on a mill is timed as FANUC and Mitsubishi do, with 1° as 1 mm; it was left out. A rapid turn is a row with unknown time. For a Haas, which goes by the part's diameter, see **Rotary feed interpretation** on the machine page. Holes drilled by indexing (`A90.` under a cycle) are drawn and timed.
  - `G53 Z0.` without its own motion code is a rapid, whatever was on before. For a Mitsubishi, set **G53 without G0 or G1** on the machine page (**Machine** tab) and it uses the one that is on.
  - `G4`, `G52`, `G92` and `G68` between the holes of a cycle no longer drill a hole or change its dwell or R plane. `K0` and `L0` draw no hole. `G53` inside a cycle is drawn as a move with a warning, not as a hole.
  - On a lathe, `G1 X40. C-1.` and `G1 Z-20. R2.` are a chamfer and a rounded corner, as with the comma. `C` turned the C axis there and added minutes. It still does in C-axis mode, and wherever the program is using C.
  - `G107`, `G112` and `G113` are read as `G7.1`, `G12.1` and `G13.1`. On a Haas lathe they work Haas's way: after `G112` moves are in `X` (a radius) and `Y`, and `G107` takes the cylinder from `Q` or `R`, with `Y` as the distance around it. On a Haas mill, `G28` with no axis sends every axis home.
  - `G97` without an `S` keeps the speed that `G96` had reached, instead of an older `S`.
  - After a cycle given in `G91`, the tool is at the cycle's own R plane, past all its repeats. `G83` and `G73` no longer get an extra peck from rounding.
  - On a mill program with `M6`, a `T` on its own only selects the next tool: Vision, Chronoblade, tool stripes, Rangefinder and N Map change tools at `M6`. On a lathe, `T0` and offset changes such as `T0101` to `T0102` take no tool change time.
  - One tool keeps one name and one color however it is called: `T0101`, `T0102` and `T0100` on a lathe, `T1` and `T01` on a mill.
  - Generic Machine always uses what you set under **Bindings for Generic Machine**, also after you chose that machine yourself.

- **`X[ROUND[#1]]` follows your control.** FANUC and Haas round to 0.001 mm inside a position, so 12.3456 is now X12.346; KAIJU gave X12 on every machine. For a Mitsubishi, which rounds to a whole number, set **ROUND in a position** on the machine page (**Machine** tab). `#2=ROUND[#1]` is a whole number everywhere, as before. **Signed angles** now also counts for a formula right inside a word, such as `X[ASIN[#1]]`, in Vision and Chronoblade.

- **Lathe canned cycles are drawn and timed.** Vision draws every move and Chronoblade times it: roughing and finishing to a shape (`G70`–`G73`), grooving and pecking (`G74`, `G75`), threading (`G76`), single passes (`G90`, `G92`, `G94`), and drilling, tapping and boring in the face and the side. There are 136 of them, for FANUC, Haas, Mitsubishi, Mazak, Syntec, Centroid, Mach4, Fagor, EMCO, LinuxCNC and grblHAL, each with a Codex page.
  - The lines from `P` to `Q` are read as the shape: `G71` cuts its layers, clears hollows, and the program goes on after `Q`. Point at a line of the shape to see it as before.
  - FANUC lathes in G-code systems B and C have machine presets of their own. The Haas lathe preset now has Haas's own cycles, with `D`, `I` and `K`, `R` as a place, live tools, `G241`–`G249` and broaching. Mitsubishi M800/M80 (G-code lists 2 and 3), Mazak EIA/ISO, Syntec (types A, B and C), Centroid, Mach4 and Fagor 8055 T lathes have presets too.
  - Two new settings on a lathe's Cycles tab: **Thread pull-out** says how early a `G92` thread ends, and **Smallest thread cut** how little a `G76` pass takes. **G73 chip-break retract** is also for a lathe's `G83` and `G87`.
  - A cycle KAIJU can't work out is still marked, with the reason: a missing word, a word it doesn't know, or a shape that goes back on itself.
  - Decomposition keeps the line numbers a shape needs, so its result runs.
  - Formatting and Alert leave a cycle's counts and smallest-step values alone on every lathe: `R50` in a `G76` first line is 0.05 mm, and stays `R50`.

- **The Cycles tab lists your machine's cycles first**, and the other makers' below them.

- **You can add your own canned cycles.** A cycle is two small files: a card that says what its words mean, and a macro with its moves. **KAIJU: Make Your Own Canned Cycle…** copies one of KAIJU's to start from, for a mill or a lathe. Give it a code on the machine page's Cycles tab, and Vision and Chronoblade draw and time it like any other.
  - Haas `G83` and `G73` with `I`, `J` and `K` (pecks that get smaller), `G73` with `K` and `Q`, and the hole patterns `G70`, `G71` and `G72` are now drawn and timed with the Haas mill preset.
  - Mitsubishi's hole patterns are new: `G34` circle, `G35` line, `G36` arc and `G37.1` grid. Mazak and Syntec use the same ones, some with other codes. Set the code on the Cycles tab.
  - The Codex page **Make your own canned cycle** builds one step by step. If yours is in a control's manual, you can send it in from there, so it can be built in for everyone.

- **The Codex shows 193 kinds of canned cycle.** Each has a picture, its steps, and the makers known to use it. They cover milling, turning, threading, gear cutting and grinding. The page of each cycle KAIJU knows shows its picture too. Lathe cycles KAIJU doesn't support yet, such as Fagor `G66`, `G68` and `G69`, LinuxCNC `G70`–`G72` and NUM's, have a page that says why and what Vision shows instead.

- **Vision and Chronoblade follow positions more closely.**
  - A full circle no longer disappears when its start was reached by `G91` steps, macro maths or a `G53` retract, and a circle repeated with only its centre (`I-10. J0.`) is drawn, timed and checked.
  - On a lathe, `G28` and `G30` also follow `V`, `C` and `H`; `G50 C0`, `G52 C` and `G52 Y` set those zeros. Repeating a C angle after a retract is no longer drawn as a full turn.
  - Moves under `G54.1 P` or `G154 P` say that KAIJU doesn't know where that offset is, and travel in and out of it is unknown time instead of a made-up number.
  - `G50 S` and the machine's maximum RPM no longer slow down feed per revolution with a live tool. A dwell or cycle `P` with a decimal point is in seconds: `G4 P2.` is 2 s, not 0.002 s.
  - A move to where the tool already is counts as 0 s.
  - A report on selected lines includes the subprograms those lines call, and stays on its lines when you edit around them.

- **Vision's panels and playback work more smoothly.**
  - Small parts fill the view, lines are sharp at every size and display scaling, and turning the 3D view no longer makes it jump.
  - **Isolate** stays on its lines while you edit, shows every file a call runs, and is respected by playback's Steps.
  - In the Offsets panel, Tab goes to the next field and values not applied yet stay marked as a preview.
  - Panning during playback keeps the path under the mouse. The dot is yellow while a drilling cycle feeds. Programs with very many moves load faster.
  - **Live** keeps up when the program can only be run with the values you applied in the Macro panel.
  - The Legend no longer covers the 3D controls, and labels follow a minimum of four or more decimal places.

- **Trace follows more programs the way the control does.**
  - `IF[...]THEN GOTO 20` and `ELSE GOTO 20` jump; they were ignored without a word. `IF [...] THEN;` starts a block, and `THEN` and `ELSE` need no space after them.
  - A comparison written right against a function is read, as in `IF[#1LTABS[#2]]GOTO 10`; it was reported as a condition KAIJU can't work out.
  - `DO1 ... END1` without `WHILE` repeats until something jumps out of it, `N40M30` ends the program, `GOTO100` finds `/N100`, and `GOTO[#1*100]` is no longer refused for a rounding error.
  - Loops that do end are no longer stopped as endless when they end through a flag set later, or at an `ELSE` after another block. Long loops with many macros no longer use gigabytes of memory.
  - `SQRT`, `ASIN` and `ACOS` allow a value a hair out of range, as left by adding steps such as 0.1.
  - `#5001`–`#5003` are marked as assumed where the position isn't known, such as after a `G28` without work offsets or after `G54.1`.
  - A loop that waits for the clock (`WHILE [#3001 LT 60000] DO1`), as in a warm-up, runs once and the program goes on. Chronoblade shows the wait as a row with unknown time.
  - `MOD` rounds both values to whole numbers first. `SQR`, `RND` and `ATN` are read as `SQRT`, `ROUND` and `ATAN`.
  - The status bar says **ready, 1 problem** when a run got past a problem. Its tooltip, Vision and Chronoblade say where, in which file, and what was assumed.
  - N Map draws no arrow for flow that didn't run, draws one into the first block of an endless loop, and a click on a block always goes to it.

- **Inch programs work on a machine set up in millimetres.** There is nothing to set. In a `G20` program, rapid rates, offsets and other positions that can only be millimetres are converted, and the standard `G83` clearance and `G73` retract stay 1 mm and 0.5 mm. A program that changes between `G20` and `G21` after its first move gets a warning. Metric programs aren't affected.

- **Programs in other files are part of the picture.**
  - Vision, Chronoblade and Decomposition name a called file's lines, such as `O2000.nc:4`, and its moves show their own code.
  - Alert checks the lines of called files too, and puts what it finds on the call.
  - A called file uses its own macro names, calls look in the calling file first, and a changed, reopened or newly saved file is noticed from any tab.

- **Alert is quieter where the code is right, and catches more where it's not.**
  - New: a program without `G20` or `G21` is checked in the unit of the maximum cutting feed. An inch program could go 25 times over the limit unseen.
  - New: a missing decimal point in packed code (`G0X100Y20`) and after a space (`X 100`), overlapping loops, `N100GOTO200` without an `N200`, a feed move without `F` under `G93`, and a turning cut without `M3` after a live tool section are flagged. With the mill's stopped-spindle check on, so is a cut after `M6` with no new `M3`.
  - Gone: warnings on zeros without a decimal point (`X0`), on `N` in `GOTO N20`, `M98 P1 N5` and `G10 L50`/`L52` blocks, on text in `DPRNT` and `;` comments, on rigid tapping, and on repeat counts such as `K3` in a lathe's `G83`.
  - An arc is called illegal only when its start, end and centre are known. If a macro can't be worked out, KAIJU says so instead.

- **Reconstructor leaves whole numbers and text alone.**
  - Counts, thread angles and offset numbers stay whole: `R` and `A` in lathe `G73` and `G76`, `R` in `G5.1`, `J` in tapping, `K` and `L` repeats, `H` on a mill and in `M98 H21`, and `P 9010` typed with a space.
  - A comment with an extra `(` stays closed, `DPRNT[...]` is left as written, and `N10 /2` stays a block skip.
  - Packed words before a macro or bracket are separated: `G1X5Z-#100` becomes `G01 X5.000 Z-#100`.

- **Sense and Macro Hunter stay with the right program and line.**
  - In a file with several programs, a `GOTO`'s hover, link and marker go to the `N` label in its own program. `N20GOTO40` and `/N20` are recognised.
  - Pointing at a macro shows its value even when the program never sets it, such as `#5021` or one set by a called file.
  - A motion hover no longer moves an axis to 0 for a macro the program never sets.
  - Macro Hunter follows a change of Block Delete, machine or called file without an edit, keeps a pinned line in its place, shows a macro with an Alias name once, and opens the history of a long loop at once.
  - `<` in one comment and `>` in a later one no longer hide the code between them, and a value with a space after its minus sign (`Z - 5.`) is read.

- **Coil's arcs and helixes hold on to what you typed.**
  - The line out is found again when lines are added above it, so **Insert** no longer writes over another line.
  - **Abs** and **Inc**, `G2` and `G3`, and a moving caret no longer change the arc, and typing keeps every digit. **Turns** writes the number of turns you type.
  - Inch programs are checked as closely as mm ones, and small inch arcs are possible.
  - Centres are read in the active work offset after a `G53` or `G28` retract. A loop inserted after a `WHILE` line takes the next free `DO` number.

- **All of FANUC's mill drilling cycles are drawn and timed.** They were checked step by step against FANUC's own manual.
  - `G87` back boring goes down past the part to `R`, cuts up to `Z`, and comes back out. `G88` is drawn too; the time you take to move the tool out by hand isn't counted.
  - `K` and `L` repeats, and cycles in `G91`, are drawn and timed hole by hole. They were unknown time.
  - `G76` waits at the bottom with `P`, and `G74` and `G84` wait again at `R`, so times with a `P` are longer than before.
  - Haas `G73` and `G83` repeat with `L` in `G91`, and so do drilling cycles you add yourself.
  - Every cycle page in the Codex names the manual and page it comes from.

- **`M98 P31000` runs `O1000` three times with the FANUC presets,** as FANUC's manual says. It looked for `O31000`. With an `L`, `P` is only the program, as before. A FANUC machine you added earlier keeps its old setting: change **Subprogram numbers** on the machine page, or add it again. Haas and the others stay as they were.

- **VS Code's Outline lists your program's tools and N codes.** It's in the Explorer, and Ctrl+Shift+O searches the same list. It used to be filled only with **Sticky tool and N code** on; that setting now only pins the lines while you scroll.

- **KAIJU.NC speaks Japanese.** With VS Code set to Japanese (日本語), menus, commands, settings, Sense's hovers and bottom bar, warnings, messages and pages are in Japanese. The Codex and the code KAIJU writes stay in English, and so does anything not translated yet. In English nothing changes. More languages can be added the same way: see `documentation/localization.md`.

- **The tabs on the machine page are easier to see.** They are bigger, look like tabs, and the open one is filled in.

- **Machine page and settings save what you see.**
  - One machine KAIJU can't read no longer keeps the page blank or stops you choosing another.
  - A program that only changes tools with `M6` and calls other files is read as a mill, if nothing points to a lathe.
  - Saving no longer undoes changes made elsewhere while the page was open, a half-typed number on another tab is named, and **Undo** reverses only the change beside it.
  - A shop file you export over is now offered to the people who use it, and updating a machine keeps your own offsets.
  - The Safety tab shows **Require a programmed RPM limit while running in constant surface speed** on lathes.

- **Alias, Decomposition, Chronoblade and the editor.**
  - Alias no longer writes `__KAIJU_ALIAS_SOURCE_0__` into a line that names its own macro twice, keeps the numbers in header comments that give a default, and says which lines it can't rename.
  - Decomposition asks again for a macro that is only used in a word, such as `X#500`. It warns about what it leaves out, such as `#3006=1(FLIP PART)` or an offset write, and gives a calculated `S` as a whole number.
  - Orphan Killer and Alert count a macro in a touch value, `G31 Z-10. (TOUCH [@#101])`, as used.
  - Chronoblade's report keeps its width, open groups and scroll position when it refreshes, and opens about 40% faster for large programs. Times no longer read `1 min 60.0 s`, and in narrow panels the machine details no longer cover the totals.
  - Ctrl+/ makes real G-code comments: `G1 Z-5.` becomes `(/ G1 Z-5.)`, and pressing it again restores the line.
  - Editor colours no longer run on after an unclosed bracket.

## [0.9.8]

- **Reconstructor and Alert handle nested FANUC Macro B expressions cleanly.** Reconstructor now indents `WHILE` loops with nested brackets (`WHILE[[#100 LT 10] AND [#101 GT 0]] DO1`) and dedents `END` lines with `N` numbers or `/1`–`/9` block skips; formats every number inside nested bracket address expressions (`X[SIN[30]+COS[60]]`, matching Alert's missing-decimal check); preserves `/1`–`/9` block skips, scientific notation (`1.5e-2`), and `;` comments on LinuxCNC/Mach machines (`semicolonMode: "comment"`); keeps `,R`/`,C` corner addresses intact, spaces `POW[...]` operators, and keeps a space after mid-line comments; and preserves same-block `H` offsets on `G43.4`/`G43.5`. The macro expression and condition parsers now also guard against pathological bracket/condition nesting instead of overflowing the stack or hanging.

- **3-digit lathe tool codes match 4-digit turret timing.** Chronoblade now reads 3-digit station+offset tool codes such as `T606` and `T102` the same way as `T0606` and `T0102` (station 6 offset 06, rather than station 606), matching Tool Change Z checks and Reconstructor. Sense's GOTO-fork alert also recognises spaceless `GOTO10`, and KAIJU Settings' **Reset to default** button now resets non-editable object/array settings cleanly.

## [0.9.7]

- **`ASIN` follows FANUC, and machines can turn on signed angles.** `ASIN` of a negative value now gives FANUC's default answer, 270 to 360: `ASIN[-0.5]` is 330, not -30. A new **Signed angles** checkbox on the machine page (**Machine** tab) matches FANUC's NAT parameter (6004 bit 0). Turned on, `ASIN` gives -90 to 90 and `ATAN[a]/[b]` gives -180 to 180 (`ATAN[-1]/[-1]` is -135, not 225), in Trace, Sense, Vision, Chronoblade and Decomposition alike. `ATAN[0]/[0]` is now an error, as on the control, instead of 0. `ACOS` and one-value `ATAN` are unchanged.

- **Macro Hunter and Coil appear only with a G-code program open.** The Macro Hunter section in the Explorer and the KAIJU Coil activity-bar icon are hidden until a G-code file (`.nc`, `.tap`, `.mpf` and the other G-code extensions) is showing in an editor, and hide again when none is. Coil also has a new icon: a helical toolpath around a downward plunge arrow.

## [0.9.6]

- **KAIJU reads G10 tool offset lines.** On the machine page, the G10 row now has **Tool offsets**: the L value, an optional **Wear L**, and the letters for nose radius and tip direction. The built-in DMG MORI lathe codes read `G10 L10 P05 X-120.5 Z40.2 R0.8 Q3`, and Vision's motion table shows it as *writes tool offset 5: X -120.5, Z 40.2, nose radius 0.8, tip direction 3*; `G10 L11` lines show as *writes tool wear offset*, with U and W shown as adding to X and Z. The path isn't offset with these values. Other built-in codes leave it empty until their format is known; set it for your own machine.

## [0.9.5]

- **Name your machine's own codes, and see the modal ones on the Sense bar.** On the machine page (Machine tab, **Tailstock and machine commands**), **Codes that aren't moves** is now a list of rows with a **+ Add code** button: a code, an optional name and an optional group, such as `M80` *Open door* and `M81` *Close door* in group *Door*. The name shows in the hover, Vision, Chronoblade and Alert in place of *Machine command*. Codes that share a group are modal: the last one run is shown on the Sense bar (`M80 (Open door)`), following Trace's path through jumps and calls. Machines saved before keep their codes, with no names. A code with a custom time shows it beside its row (**4 s on Timing**, which opens the Timing tab), and the Timing tab shows each timed code's name.

## [0.9.4]

- **Endless loops are highlighted in N Map and Trace.** When Trace stops on a repeating loop — including a multi-jump outer loop that contains a smaller inner loop — `MetaExecutionTrace` reconstructs the outer loop cycle. N Map highlights the stopped loop's blocks, jump rows, and arrows in red with clickable links in its header summary, and the Trace status tooltip displays `Loop: … ↻` for the full cycle.

## [0.9.3]

- **Chronoblade's total card keeps its size.** With untimed operations it reads just **Known time**; hover it for how many operations aren't included.

- **Proper names for every code, and short ones on the bottom bar.** Hovers and the bar's tooltip now use the full, manual-style names, such as *Work coordinate system 1*, *Tool nose radius compensation cancel* and *Maximum spindle speed clamp*. The bar itself uses short names that fit: `G54 (WCS 1)`, `G40 (TNRC off)`, `G50 S600 (Max RPM)`, `M08 (Flood)`. Several names were wrong and are fixed: `G10` is *Programmable data input (offsets)* (was *Coordinate setting*), `G50 S` is *Maximum spindle speed clamp* (was *Spindle limit*), `G92`/lathe `G50` is *Coordinate system setting* (was *Position set*), `G43.1` is *Tool length compensation in tool axis direction* (was LinuxCNC's *Dynamic tool length*), `G61.1` is *High-accuracy control*, and lathe *Nose comp* is now *Tool nose radius compensation* (TNRC). A name you give a code on the machine page still replaces both.

## [0.9.2]

- **Trace says why it stopped.** When a trace ends early, the status-bar tooltip now opens with the line it stopped on, the reason (for a `#3000` alarm, its message) and how it got there as a path, such as `Path: L1 ↓ L91 → L107 ↓ L121 ✕`, up to five lines long (`→` a jump, `↓` running on with no jump, `✕` the stop). A trace caught in an endless loop, or stopped by the step cap, shows the loop instead: `Path: L2 ↓ L5 → L2 ↻`. A block that falls through into an alarm is now easy to spot. An alarm stop reads **KAIJU Trace: alarm** instead of **problem**.

- **Header defaults can copy another default.** `(#160 stored thickness [@#100])` (or `{#100}`) gives `#160` the same starting value as `#100`'s own header default, so Trace, Decomposition and Alert no longer need the number written twice. Only a single macro is accepted, not an expression.

## [0.9.1]

- **Generic Mill and Generic Lathe.** Two new built-in machines in the bottom-bar machine picker. They're Generic Machine with a fixed type: every program is read as a mill, or as a diameter-mode lathe, with no automatic guessing. If a program looks like the other type, the bottom bar warns you, as it does for your own machines.
- **No squiggle on recognised-but-not-simulated codes.** The note is now a hint: hover the word to read it, with only faint dots under it, and it no longer fills the Problems panel.
- **Packed mill programs are detected as Mill.** Automatic machine type now reads words written with no spaces (`T1M6`, `G0X0.Y0.`), so programs like CAMotics' bear.nc no longer fall back to Lathe (Diameter). `G7.1` and `G8.1` no longer count as lathe diameter/radius programming.
- Moved the tool change to the right of the part in the README's lathe Vision screenshot.

## [0.9.0]

- The README now opens with a 3D Vision playback demo with a rotating view, then the refreshed Dual View scrubbing demo. It adds pictures of N Map, KAIJU Coil and a Reconstructor before and after, new Sense cards and a lathe Vision view, and a short section on machine profiles. The demos are now animated WebP, about a third of the size of the GIFs, and README pictures are no longer packed into the extension.
- Combined the README’s Sense and Macro Hunter demos into one animation showing their linked loop passes and used OLED black across the README examples.
- Vision's floating tooltips and readouts use a near-black background by default in dark themes.
- **Machine profile Safety tab** adds a tool-change Z range, measured in the active work offset, a chosen G54–G59 offset or machine coordinates, cutting feed and spindle RPM warnings, a programmed CSS limit check, and separate stopped-spindle checks. The former Tool Change Z quick toggle is now **Safety Alerts**, which pauses and resumes all configured safety checks. The Codex's **Safety alerts** page explains each check. The setting `kaijuNC.alerts.toolChangeZ.enabled` is now `kaijuNC.alerts.safety.enabled`; if you had turned it off, turn the new one off again.
- **New example: Safety alerts** (`08-safety-alerts.nc`, in the Codex) shows each safety warning. It brings its own machine, marked `· example` in the bottom bar, so your machines stay as they are.
- **Tool change Z** no longer guesses across work offsets: Z reached in one frame, such as before a switch from G54 to G55, is checked in another only when both Z offsets are known.

## [0.8.0]

- **Vision and the editor are linked.** Click a move in Vision to go to its line. Put the caret on a line, or select lines, to mark their moves; a move with no length in the view, such as a plunge from above, is ringed. On a line that runs more than once, every pass is marked faintly and the chosen occurrence brightly. It's the occurrence chosen in Sense tooltips and Macro Hunter, and clicking a pass chooses it there too. Where moves overlap, click again for the next one; entries of a pinned merged node can be clicked too. Click empty space or press Esc in Vision to clear the marks.
- **Isolate** in Vision. Select lines in the editor, or put the caret in an N block, and click **Isolate** to see just those moves. A readout beside the zoom says what is shown; click it to show everything. It stays through Live refreshes.
- **Real-time playback in Vision.** **Play** runs the program with Chronoblade's times: the dot travels along each move, waits through tool changes and dwells, and shows the time so far and the total. Choose a speed from ½× to 100×, or **Steps** for one event at a time, as before. A move without a known time takes one step.
- **A machine's own command codes.** List the codes that aren't moves under **Tailstock and machine commands** on the machine page (Machine tab); the list starts empty. Words on a listed G-code's block no longer move an axis or change the tool, speed, feed or mode; listed M-codes are reported and a move on their line still runs. Vision and Chronoblade show them as recognised, not simulated, and Alert warns when a motion code shares a listed G-code's block. For one listed G-code you can also enter where it leaves the turret, as numbers or taken from words on the block.
- **A shorter right-click menu.** Vision and Chronoblade stay at the top and Quick Toggles at the bottom. Reconstructor, Alias and Rangefinder are now under **KAIJU Edit**; Macro Hunter, Decomposition and Orphan Killer under **KAIJU Inspect**; machines under **KAIJU Machine**; and Codex, Settings and File Settings under **KAIJU Help & Settings**. Shortcuts are unchanged.
- **New: KAIJU N Map** (right-click **KAIJU Inspect**). A tab showing the program's N blocks and the jumps between them: how often each block ran, which `GOTO`s were taken, where computed jumps went, and `WHILE` passes. Click to go to the code; point at a block to see only what it connects to. If Trace stops early it says where, and counts there end in `+`.
- **New: KAIJU Coil** (its icon in the activity bar, or right-click **KAIJU Edit**). Draws a circle, arc, helix or spiral at the caret and writes the code. Type any values that fix the shape and it works out the rest.
  - On an arc, it edits that arc and the line after it: tangent at either end, or the line out at any angle.
  - Fields take numbers, macros and expressions, and worked-out words follow your macros. It never adds macros; a helix or spiral is plain lines, or a `WHILE` loop with a macro you choose.
  - Absolute or incremental (`U`/`W` on a lathe), any plane, and feed worked out for the wall. Circles, helixes and spirals can be changed again later from their `(KAIJU …)` comments.
  - The lines after keep their G code, feed, plane and mode. Coil warns about rapids at depth, arcs that no longer fit and turned coordinates, and writes nothing where the code would be wrong, such as inside a drilling cycle or under `G41`/`G42`.
- **Sticky tool and N code** (off by default): keeps the tool and N code you're in pinned above the program while you scroll, through VS Code's Sticky Scroll, and lists them in Outline and Ctrl+Shift+O. Turn on `kaijuNC.sense.stickySections.enabled`. An N line just before a tool change belongs to the new tool.
- **A blocked GOTO stops Trace.** A `GOTO` that is taken to an N number that doesn't exist now stops the run there, as it would on the control; before, only computed targets did. Alert flags computed targets too, such as `GOTO[#1*100]`, when Trace reaches one that doesn't exist.
- **`M98` subprogram calls are followed** in Trace, and so in Vision, Chronoblade, Decomposition, N Map, Macro Hunter and Alert. `M98 P1000` runs `O1000` from the same file or folder, `M98 H21` runs `N21` in the same program, and `L` repeats. `M99` goes back, `M99 P50` goes back to `N50`. See **Subprograms** in the Codex.
  - Vision marks where the path enters (▼) and leaves (▲) a subprogram, and N Map shows each call and how often it ran.
  - A call whose program or N number can't be found stops Trace with a *Blocked call* error.
  - Two machine settings: **Subprogram numbers** (what `M98 P31000` means) and **M97** (`M97 P21` calls `N21`; on in the Haas presets. Turn it on yourself on a Haas machine you already added).
  - In a file with several programs, `GOTO` targets and N numbers are checked within each `O` number, and Trace ends at the next one.
  - `M99` in the main program now ends the run, and `M99 P50` there jumps to `N50`.
- **`G65` macro calls are followed** too. Arguments become `#1`–`#33`, which each macro program has its own set of. A program that can't be found, such as a probing cycle in the control, is skipped with a warning, and the rest of the program is still drawn and timed.
- **Empty macros work as on the control.** `#100=#0`, or a `G65` argument left out, is empty: `IF[#100EQ#0]` is true, `IF[#100EQ0]` is false, and `X#100` is ignored instead of moving to X0. A macro set to 0 no longer counts as empty. One your program never sets still matches both. If your control counts empty as 0, set **Empty macros** on the machine page.
- **`G66`/`G67` modal macro calls are followed**, and `G66.1`. The program runs after each move, and the `G66` block is no longer drawn as a move. See **Subprograms and macro calls** in the Codex.
- **System variables.** `#4001`–`#4120` (modes) and `#5001`/`#5041` (positions) read what the program has set so far, so a macro that saves and restores `G90`/`G91` works. One KAIJU can't know, such as a probe position, is empty and marked as assumed, so it can't move an axis to 0.
- **`Z-[#18+#26]` is read.** A sign before an expression in brackets made KAIJU leave that axis out.
- **Subprogram folder** (machine page, Machine tab). A called program that isn't in the program's file or folder is looked for there. Use it for stand-ins for probing macros that are in the control, kept apart from the programs you send to the machine. Machine files don't include it.
- **`G31` skip moves are feed moves.** One used to be drawn and timed like the move before it, often a rapid. It counts for its own block only, and goes to its end unless its comment says where the probe touches: `G31 Z-10. F100. (TOUCH [@-3.2])` or `(TOUCH {-3.2})` stops at Z-3.2, and `#5063` reads -3.2. The value can be a macro or a sum, and one that isn't on the move is a miss. See **Probing** in the Codex.
- **Work offsets as macros.** `#5221=-20.` sets the X of `G54` as `G10 L2 P1` does, and `#5221` reads it back, for `G54`–`G59` (`#5221`–`#5323`) and the external offset (`#5201`–`#5203`). Vision lists each write in **Motion table**. Decomposition keeps it in the code. An offset that isn't known is empty and marked as assumed. See **Subprograms and macro calls** in the Codex.
- **`G30`, `G29` and `G27`.** `G30` used to be drawn as a move to its own axis words. It now goes through the intermediate point to the machine's 2nd, 3rd or 4th reference position, which you enter on the machine page (**Offsets**, **Reference positions (G30)**). Without one, the axis is unknown until the program moves it again, and the moves in between aren't drawn or timed. `G29` comes back through the intermediate point, and `G27` is a rapid. See **Machine mode** in the Codex.
- **Lathe `G50 X Z` sets the position** instead of being drawn as a move, like `G92` on a mill. `G50 U W` adds to it, and `G50 S` is still the spindle limit. If each tool has its own `G50`, each path is drawn shifted by the difference.
- `G92` is applied after a `G28`, and where KAIJU doesn't know the position yet it sets it without shifting the work offsets.
- **Lathes start in X-Z.** Before a `G17`, `G18` or `G19`, arcs on a lathe are now in X-Z. They used to be drawn as straight lines with an arc warning unless the program had a `G18`. On the machine page, **Arc plane** still sets another startup plane.
- **`G96` follows `G20` and `G21`.** Constant surface speed is ft/min in an inch program and m/min otherwise; it used to be m/min unless you set ft/min, so an inch program's RPM could be far too high. To keep one unit, choose it under **CSS surface-speed units** on the machine page. Machines you've already saved keep the unit they have: check it there if you run inch programs.
- `G96` RPM on a radius-programmed lathe is no longer twice what it should be.
- **`G93` is calculated.** A block with inverse time feed takes 60/F seconds, however long its move: `G93 G1 X10. F2.` is 30 seconds. It used to be timed as feed per minute. A block without its own `F` has no time, and neither do a cycle's moves.
- **Threads are feed moves.** `G32` on a lathe and `G33` on a mill used to be drawn and timed like the move before, often a rapid. `F` is the lead per revolution, whatever the feed mode. Both are on the machine page's **Controls** tab.
- **The bottom bar follows the machine's bindings.** Units, compensation, tool length, work offset, path mode, spindle and coolant codes were fixed; they're now rows on the machine page's **Controls** tab, so they can be changed like the others, and the rest of KAIJU acts on the codes you set. Alert's **Unbound G-code Alerts** no longer reports `G20`, `G40`, `G43` and the like.
  - Rotation, scaling, mirror image, polar coordinates and modal macro calls are shown while they're on. `G44`, `G43.4`, `G43.5`, `G62`, `G63`, `G154` and lathe `G46` are shown.
  - `G54.1 P1` takes the place of `G54`, and goes away at the next work offset. It used to stay.
  - After `G80` the bar shows the motion mode the next move uses, instead of `G80`.
  - Codes that were named wrongly are gone or renamed: lathe `G07`, `G08`, `G68` and `G69`, `G90.1` and `G91.1` where the machine doesn't have them, and `G61`/`G64` on mills. `G41.1` and `G42.1` count as compensation only on a machine you've bound them on (LinuxCNC).
- **Name a machine's codes.** A **Name** beside each code on the machine page's **Controls** and **Cycles** tabs is what the bottom bar calls it on that machine. `kaijuNC.sense.modalNames` still works for codes the machine has no name for.
- **Hover a code for its definition.** Any `G` or `M` code that isn't a move shows what it is on this machine, by your own name if it has one, and links to its Codex page if there is one.
- **Ctrl+Click a call** to open what it calls: `M98`, `G65` and `G66` go to the program, in the same file, its folder or the subprogram folder, and `M98 H21` to the N block.
- **`G07.1` cylindrical interpolation** on lathes. `G07.1 C20.` to `G07.1 C0` is drawn and timed on the surface of a 20 mm radius cylinder, with `F` along the surface, and Alert checks its arcs. Its radius used to be read as a C move, and its moves as ordinary C moves. Vision has a new plane for it, **Unrolled cylinder**. Not yet checked on a machine. See **C axis and mill-turn** in the Codex.
- **Live tool.** `M13` and `M14` on the DMG MORI codes are shown on the bottom bar, and `S` is then the live tool's RPM, also after `G96`. On other lathes set the codes on the machine page's **Controls** tab.
- **The current mode.** Once a lathe program uses the C axis or a live tool, the bottom bar starts with Turning, Live tool, C-axis, Polar or Cylinder. Vision shows it in move tooltips and during playback.
- **Quick Toggles has a Codex page**, with how Block Delete works.
- `G10 L2` no longer cancels a `G52` or `G92` shift that is on.
- `F`, `S`, `T` and `M30` in a `G65` or `G66` block are arguments: they no longer change the feed, speed or tool, or end the program, in As written reports.
- `T` in a `G65` block is an argument, no longer taken for a tool call. Alert no longer says `#0` is used without an assignment.
- **Macro Hunter** has a **Change** column: how much each macro changed since the line executed just before. The green and red values still compare with the line's previous occurrence.
- **New warning: tool change too low.** Set **Lowest tool change Z** on the machine page (Machine tab) and Alert cautions on any tool change run below it. Switch it with **Quick Toggles > Tool Change Z Alerts** (`kaijuNC.alerts.toolChangeZ.enabled`). Nothing is checked until the machine has a Z.
- **New warning: a macro this machine can't use.** List the macros your programs can use, such as `1-33, 100-199, 500-999, 1001-`, under **Usable macros** on the machine page (Machine tab), and Alert cautions on any other, set or read (`kaijuNC.alerts.usableMacros.enabled`). Nothing is checked until the machine has a list.
- **Sense tooltips are easier to read.** Motion, macro, N-label, GOTO and bottom-bar tooltips now have a coloured badge, separate blocks and aligned columns. X, Y, Z, C, F, S and R have the colours they have in the editor, including ones you've customised, and adapt to light and high-contrast themes.
  - A line that runs more than once shows `‹ 1/12 ›`. Click the arrows to step through its occurrences, or the count to open the line in Macro Hunter, which stays on the same occurrence. This replaces "Occurrence 1 of 12".
  - A move lists each axis with its start, end and change. Axes that were never set are left out, a move that turns C shows it, and a move between work frames (such as `G53`) says which frame each position is in.
  - *Angle from X* is replaced by angles that suit the machine. On a mill, and in polar interpolation, **Angle** is measured from both axes of the working plane, with an arrow for its direction, and **Ramp** is the angle out of it, also on a helix. On a lathe, **Taper** is measured from Z and from X. Moves along one axis have no angle.
  - Polar interpolation's second axis is called C, as programmed, instead of Y.
  - On a lathe, a move with C held still keeps its angle, and an arc its radius and sweep, after the program has set a C position.
  - Arc tooltips fit without scrolling, and warnings come first so they're never scrolled out of sight.
  - Macro tooltips show the macro's name and its value at the chosen occurrence, then each occurrence's number boxed with its value, in green where it went up and red where it went down. Click a number to choose that occurrence.
  - Label references have one line each with the program text coloured as in the editor; they used to run together on one line.
  - The bottom bar's tooltip lists every active modal code with its meaning, also when the bar shows codes only.
  - `kaijuNC.sense.syntaxColoredHoverValues` (*Colour tooltips*) is no longer experimental and is now on by default. Off keeps the layout without those colours.
- **Warpaint sections are removed**, with their panel, command, `Ctrl+Alt+W` shortcut and `kaijuNC.warpaint` settings. Sections you saved no longer show. The tool stripes beside the program look the same; `kaijuNC.syntax.toolDecorations.enabled` still switches them.
- **`G4 X1.` no longer moves the tool** in Sense hovers, Alert's arc check and `#5041`. The X or U of a dwell is a time; it was taken as a position for the moves after it, which Vision and Chronoblade never did.
- **Motion hovers work on code without spaces**, such as `N10G01X5.F100.`. The hover of a `G0 G28` block is the whole reference return, no longer a move of zero distance.

## [0.7.2]

- **Vision's Isometric view is now 3D, with SolidWorks-style camera controls.** Middle-drag rotates about the screen's axes with the model following the mouse, so the part can tumble freely. Ctrl+middle-drag or left-drag pans, Shift+middle-drag zooms, and the wheel zooms at the cursor. The **Free rotate** switch is gone.
- **The 3D view picker is a box with a dot on each of its eight corners:** upper dots view from above, lower dots from below, replacing the Above/Below switch. The bottom-left corner's edges are coloured X, Y and Z in the same colours as the compass.
- **Illegal-arc tolerance now defaults to 0.02 mm** (was 0.001 program units), so CAM rounding of an arc's centre offset, such as `I-7.199` on a 7.200 radius helix, isn't flagged. `kaijuNC.alerts.illegalArcs.tolerance` is now in millimetres and is converted in G20 programs; if you set it in inches, multiply it by 25.4.
- **Turning Vision's Live on refreshes the report straight away.** It used to wait for your next edit.
- **Vision rapid moves stay cleanly dashed where they overlap.** An approach and its retract over the same line, or several rapids from a tool-change point, used to interleave their dashes into a near-solid smear that changed as you zoomed; they now dash in step.

## [0.7.1]

- **Removed the LinuxCNC/PathPilot machine preset.** KAIJU is built for FANUC-style controls and doesn't read LinuxCNC's O-words or named parameters. A machine you already added from it keeps working.
- **Alias** no longer restores the wrong variable when two header comments make the same name (`Stock diameter` and `Stock-diameter`). Both variables keep their numbers and a warning names both declarations.
- **Auto semicolon** goes after the last word of the block, also when a comment sits in the middle: `G1 X10. (rough pass) Y20.` is no longer split into two blocks.
- **Vision and Chronoblade stay with the program they were opened on.** Their actions no longer reach another file when that program isn't visible, and a report on a selection keeps the lines it was opened with when you move the caret. If the program has been closed, they say so.
- **Chronoblade** no longer shows unknown time as a complete total: the Total card reads *Known time · 2 untimed*, section times are marked `+ ?`, and **Hide zero labels** keeps sections that have untimed operations.
- **Alert** flags every unbalanced bracket and parenthesis. Extra closers such as `())` and `X[2.]]` were never reported, and neither was a missing `]` in nested brackets such as `X[1.+[2.]`.
- Sense's N-label markers and highlights no longer re-read the whole program on every caret move.

## [0.7.0]

### Breaking and behaviour changes

The same program can now be drawn, timed or checked differently.

- **Sense follows execution order.** Motion hovers and the cursor status bar now use the path Trace actually ran (`GOTO`, `IF`, `WHILE`) instead of reading top to bottom. A line that runs more than once shows its first occurrence and the count, or the occurrence you select for it in Macro Hunter. Lines Trace didn't reach are still read top to bottom, and say so.
- **Codes now belong to each machine** instead of separate G-code profiles, so changing a duplicate's codes no longer changes the original. `kaijuNC.gCodeDialect.customProfiles` is no longer read: **a machine that used a custom G-code profile shows as unavailable until you choose its built-in codes on the Machine tab and enter its changes again.** It never falls back to FANUC by itself, and until then it doesn't stop you saving or importing other machines.
- **One current machine.** The machine in the bottom bar is now the machine every program is checked, drawn and timed as, named by its short name and type (`Lathe 3 · Lathe Ø`). Its tooltip is an identity card with links to switch, edit and export, and it warns when a program looks like it's for the other machine type. Clicking it opens **KAIJU: Select Machine**. On first start, per-file machine choices are folded into one current machine (your most-used one, if you hadn't picked a default).
- The machine page's **Use for this program** and **Set as default** are replaced by **Use this machine**, and **Save profiles** is now **Save machines**.
- The `G10` work-offset **P map** and **write rule** are now edited on the machine page's Controls tab, under the coordinate-setting row. The separate KAIJU G-code Profile editor has been removed: edit codes on the Controls and Cycles tabs. Existing keybindings for it open the Controls tab.
- **Lathe arcs with I/K centres are drawn correctly in diameter programs.** `I` was halved like a diameter X; it's a radius value, as on FANUC lathes, so `G2 X40. Z-10. I10. K0` from `X20.` is the 10 mm radius arc it should be (it used to be flagged as illegal or drawn with the wrong centre).
- `G28` now goes through its intermediate point to machine zero (G53 zero) in Vision, Chronoblade and Sense, instead of stopping at the intermediate point. It's a new **Reference return** binding (default `G28`) in every G-code profile.
- `G52` (local coordinate shift) and `G92` (position set) now shift every work frame instead of being drawn as rapid moves.
- Macro math now matches FANUC: `FIX`, `FUP` and `ROUND` give the right answer for negative values, `ATAN[a]/[b]` and `ATAN[a,b]` return the quadrant-correct angle (0–360), and `LN`, `EXP` and `POW` are evaluated.
- Blocks KAIJU recognises but doesn't simulate yet are no longer drawn as moves. That covers lathe `G70`–`G76` cycles (no more `U`/`W` steps or a diagonal `G76` cut; the tool stays at the cycle's start point), `G68` rotation, `G51` scaling, `G51.1` mirror, `G16` polar coordinates, and `M98`/`G65` calls. Vision marks them with an orange *Recognised, not simulated* marker, moves made while a transform is on say so, Chronoblade counts cycle and call time as unknown, and Alert adds an information note (`kaijuNC.alerts.notSimulated.enabled`).
- **Ten more mill canned cycles are simulated** in Vision and Chronoblade: `G82` (dwell), `G83` (full-retract pecks), `G73` (chip-break pecks), `G84`/`G74` (tapping), `G85`/`G89` (bore and feed out), `G86` and `G76` (bore and rapid out), alongside `G81`. G83's peck clearance and G73's chip-break retract are machine settings. The cycles' Codex pages now explain each step and word, and list the code each control uses (FANUC, Haas, Hurco, LinuxCNC).

### Added, improved and fixed

- **Isometric view in Vision.** Choose **Isometric** under Plane to view the path from any of eight corners, or turn on **Free rotate** and drag. Grids can be shown on the XY, XZ and YZ planes, around the path or through a work coordinate system's zero; lathes keep X up.
- Vision's **Zero lines** follow work offsets the program writes with `G10 L2` instead of staying at the Offsets panel's values.
- Vision's **Motion table** button moved up beside the zoom buttons.
- **Block Delete** switch in **KAIJU Quick Toggles** (default Off). On skips blocks starting with `/` or `/1`–`/9` in Trace, Vision, Chronoblade, Decomposition, Sense and Alert's motion checks, and the Trace status shows it.
- `IF` and `WHILE` conditions using `OR` or `XOR`, or written without spaces such as `IF[#1EQ1]GOTO10` and `N10WHILE[#1LT3]DO1`, are now evaluated instead of silently treated as false.
- A condition or assignment KAIJU can't evaluate is listed under Trace problems with the reason, and the macro is left empty instead of being set to zero. Division by zero stops the trace, as the control's alarm would.
- The trace step limit now defaults to 1,000,000 (was 20,000), so large CAM programs are traced in full by Trace, Vision, Chronoblade, Decomposition and Macro Hunter. Tracing is several times faster, and a `WHILE` loop that can never end (such as a forgotten counter increment) is stopped on its second pass with the reason.
- Alert no longer re-checks the whole program on every keystroke: it waits for a short pause in typing, so large programs stay responsive. Checking itself is also about 40% faster.
- The Sense status bar and motion hovers no longer re-read the program from the top on every cursor move or keystroke; in a 100,000-line program each move now takes a few milliseconds instead of over a second.
- An R arc a hair short of a semicircle, as CAM output often rounds it, is drawn as the semicircle the control cuts instead of a straight line. An arc that really can't be built is still shown as a line, now with a warning.
- Alert: "Feed rate on a rapid block" now follows the block's effective motion code (`G0 G1 … F` is a feed move), and a new caution flags blocks with more than one motion code. Canned-cycle repeat counts such as `K3` in `G81` are no longer flagged, and Format Document leaves them as whole numbers.
- **KAIJU Settings page** (**KAIJU: Settings**): every KAIJU setting in plain words, grouped and searchable, with *Core* and *Changed* filters. Each option shows its default and where it's set, with Reset. Examples are produced by the real formatter and number formatter, and pictures (toolpath style, view orientation, bottom bar, Warpaint tint, arc tolerance) redraw as you type. Everything stays in VS Code's Settings too. The current machine and Generic Machine's bindings are picked by name from your machines, and each setting's formal VS Code description is folded away under its plain explanation.
- When you add a machine from a preset and give it your own name, the bottom bar shows that name instead of the preset's short name.
- Machine presets for FANUC mills and lathes, Haas NGC mills and lathes, Hurco (ISNC), LinuxCNC/PathPilot and DN Solutions Lynx, each with its control, sources and confidence.
- Share machines as `*.kaiju-machine.json` files: export and import (with a preview), a shared `.kaiju/machines` shop folder, and copy/paste as text. You choose whether to include work offsets and the toolsetter offset.
- **One machine page.** The machine page now has **Controls** and **Cycles** tabs with the keybinding table: type the code your machine uses for each function, see the FANUC / ISO default beside it, search, reset a row or the whole tab, and undo when a code moves from another function. Changing a code on a machine that uses a built-in profile gives it its own copy. An **Identity** section adds a short name for the bottom bar, the control and the source.
- Lathe cycles can be bound on the machine page's **Cycles** tab instead of showing *Unavailable*.
- At startup, the already-open program is checked with its saved machine and G-code profile (including custom profiles) instead of the defaults.
- Alert now recognises `WHILE` and `END` written straight after a sequence number, such as `N5WHILE[#1LT3]DO1` and `N6END1`.
- A header default no longer needs a name: `(#100 [@3.000])` and `(#100 {3.000})` set the starting value without creating an alias. A macro with a header default no longer gets the orphan caution or appears as undefined in Orphan Killer. The Trace tip now shows the `[@3.000]` form.
- Alert: the missing-feed and illegal-arc checks follow the program's execution path (GOTO, WHILE, IF branches, stopping at M30) instead of reading from the top of the file. They share KAIJU Trace's run, and lines that don't run aren't checked.
- Tracing programs with long macro loops takes about half the time: each expression and condition is parsed once instead of on every pass. The trace runs in short slices, so a long program no longer freezes the editor, and it's kept when nothing it reads has changed: switching tabs, saving or editing a comment doesn't rerun the program. Vision, Chronoblade, Decomposition and Macro Hunter share one trace.
- Alert: new cautions for **a feed move before any feed rate is set** (the first `G01`/`G02`/`G03` or canned cycle with no `F` yet, or `F0`; subprograms ending in `M99` are skipped) and **an address used twice in one block** (`G01 X10. X20.`). Each has its own setting.
- New **Arc centres absolute / incremental** rows in the keybinding table. The LinuxCNC preset binds them to `G90.1`/`G91.1`, so arcs with absolute I/J/K centres are drawn and timed correctly, and the bottom bar shows the mode.
- The machine page has a **Delete** button, with a confirmation.
- Machines added from the Haas mill and LinuxCNC presets now have `G90`/`G91`, `G94`/`G95` and `G98`/`G99`; they were missing. A machine already added from those presets needs to be added again.
- **Rapid rate units** (machine page → Timing): enter your machine's rapid rates in mm/min or in/min and Chronoblade converts them for inch (`G20`) and metric (`G21`) programs. Before, an inch program on a machine with mm/min rates got rapid times 25.4 times too short. The default keeps the old reading (the program's units per minute).
- **What a `;` means is now a machine setting** (Machine tab): the end of a block (FANUC, Haas; the default) or the start of a comment (LinuxCNC, Mach). With comments, `G1 X10. ; go to X50` no longer moves to X50, and Trace ignores an `M30`, `GOTO` or macro assignment after the `;`. With end-of-block, Alert notes that text after a `;` is a second block, which KAIJU still reads as part of the first. The LinuxCNC preset uses comments.
- Alert now checks arc lines that continue a modal `G02`/`G03` (a block with axis words after a `G02`), not only blocks that repeat the code. An arc that gives both `R` and `I`/`J`/`K` is still flagged, now explaining that controls disagree on which one wins.
- Example 03 (syntax gallery): the address-colour line now starts with `G01`, so it's no longer an accidental arc under the earlier `G03`.
- An arc whose centre offsets give different start and end radii (which the control rejects) now says "Illegal arc" in Vision, Chronoblade and the Sense hover too, not only in Alert.
- Moves made while cutter compensation (`G41`/`G42`) or lathe nose radius compensation is on now say, in Vision's Notes, Chronoblade and the Sense hover, that the programmed path is drawn, not the tool centre.
- `,R` corner rounding and `,C` chamfer are no longer read as the arc radius `R` or a C-axis move: `G02 X20. Y10. R10. ,R1.` is drawn as the R10 arc it is.
- **`,R` corner rounding and `,C` chamfer are drawn and timed** in Vision, Chronoblade and the Sense hover. `,R` works between straight moves and arcs, `,C` between straight moves, on mills and lathes. A corner KAIJU can't apply (too big to fit, next to a rapid, `,C` beside an arc, …) is drawn sharp, with the reason in Vision, Chronoblade and Alert.
- Format Document with semicolons on no longer adds a lone `;` line at the end of a file that ends with a newline.
- Every canned-cycle Codex page now has a worked example (new for the lathe cycles, `G87` and `G88`), checked against what Vision and Chronoblade do. Cycle and machine Codex pages now describe the machine page's Controls and Cycles tabs.
- Every KAIJU panel, including the Macro History sidebar and the *Machine unavailable* page in Vision and Chronoblade, now runs under a strict Content Security Policy with a cryptographically random nonce. The unavailable page uses VS Code's styling, speaks of machines rather than profiles, and its button opens the machine page as **Open Machines**.

## [0.6.6]

- Trace, Decomposition, Vision, and Chronoblade follow macro-variable and bracketed `GOTO` targets, including conditional jumps.
- Syntax highlighting colors the full decimal Q word, such as `Q5.000` in a `G83` block.

## [0.6.5]

- Vision keeps start and stop readouts in the frame of the commanded point when work offsets shift the plotted path.

- Added a shared X/Y/Z work reference shift in Machine Profile → Offsets for machines where all tools use the same touch-off reference.

- Vision and shared motion analysis apply programmed G54–G59 work-offset writes from `G10 L2` in the FANUC / ISO and DMG MORI profiles. The G-code profile editor exposes the work-frame map and write rule.

- Alert and Orphan Killer accept existing KAIJU Alias header declarations for both numeric and named macro reads.

## [0.6.4]

- Added a setting to disable multiple comment-parenthesis warnings.

- Missing/invalid selected profiles now show a repair state instead of silently substituting Generic Machine or FANUC; unrelated invalid profiles no longer displace valid machines. Profile saves preserve their settings scope and verify effective values. Vision labels offset sources and retains unapplied drafts through profile refreshes.

- Fixed false unmatched-ENDIF alerts and conditional branch handling for optional-block-prefixed IF/ELSE/ENDIF, including `/1` through `/9` (issue #3).

- Header macro defaults now also accept `[@number]`, such as `(#100 = Diameter [mm][@150.000])`, with the same rules as `{number}` in Trace and Decomposition.

- Alert adds yellow orphan-macro cautions at the first use of macros never assigned in the file, with off instructions in the hover. Orphan alerts has a quiet remembered per-file Quick Toggle and a default-on Settings option, sharing Orphan Killer's inspection and ignored ranges.

- Alert adds a default-on yellow caution for F values on explicit rapid blocks such as G00 X20.00 F1.00, configurable with `kaijuNC.alerts.rapidFeed.enabled`.

- Machine Profiles adds Requires % delimiters (default off). Reconstructor adds missing standalone % boundaries without duplicating existing delimiters; semicolon insertion preserves % lines.

- Vision projects turning moves on the C0 lathe plane after C-axis cancellation even when the machine profile retains C. Playback identifies retained C in Lathe mode; dotted connectors mark projection changes on cancellation and re-engagement without adding travel or time.

- Added read-only KAIJU File Settings with a brief explanation, searchable resolved settings, saved program choices, configuration layers, Refresh, and Copy JSON. Available from the Command Palette; enable Show In Context Menu (default off) to place it beside Machine Profile and G-code Profile.

- Vision adds an optional per-program WCS numbers control above node dots, including combined numbers on merged nodes, larger text and a thicker contrast outline. Node tooltips show the full frame label with its active profile binding.

- Chronoblade now uses regular machine profiles for all timings. Removed separate timing presets and report overrides; timing values are read-only, with Edit opening the machine Timing tab.

- Vision labels work frames as WCS1-WCS6 with their active profile command, such as WCS1 (G54), across offsets, assumed start, visibility filters and the motion table.

- Added Work coordinate system 1-6 bindings with G54-G59 defaults in both mill and lathe tables. Shared motion and Sense interpretation follow rebinding, unbinding and word conflicts while retaining existing work-offset slots.

- Expanded the Codex profile guide with machine settings, controller bindings, defaults, program overrides, offsets, and machine timing settings.

- G-code Profiles separates canned cycles into their own milling/lathe tabs, with a Canned cycles Codex link beneath the tabs and per-entry reference links.

- Added a shared canned-cycle catalog and 19 Codex entries with common G commands, mill/lathe lists and binding-editor links. FANUC / ISO pre-binds runtime mill cycles; basic G17/G90 drilling expands through shared geometry/timing. Other mill entries explicitly report unknown cycle time; lathe references remain unavailable to bind.

- Added default-off alerts for literal G codes missing from the selected profile's active Mill/Lathe bindings, with an Unbound G-code Alerts switch in the right-click KAIJU Quick Toggles menu.

- Machine setting edits preserve an open Vision report's chosen plane when its machine type is unchanged.

- Fixed per-program G-code overrides dropping machine settings when the machine was inherited from the default profile.

- Vision rebases the offset panel's numbers when changing Ref. while keeping analysis and saved offsets relative to G53, including after Apply and reopening.

- The machine status-bar indicator now shows the active machine profile and G-code profile names, including per-program G-code overrides.

- Added an Offsets tab to Machine Profiles with G54-G59 X/Y/Z/C defaults shared by Vision and Chronoblade. Vision saves program overrides for both tools; frame changes and G53 now use shared physical travel for timing.

- Expanded Machine Profiles with circular turret indexing, X/Y/Z and C rapid rates, absolute C travel and rotary feed rules, spindle RPM limits, CSS units, and startup modes. Shared motion analysis now applies these settings; the existing rotary feed rule remains the default.

- Clarified the Machine Profile C-axis coordinate choices as Wrap angle to 0–360° and Continuous angle (can exceed 360°).

- Orphan Killer adds clickable macro/line navigation with synchronized report and source highlights, plus Previous/Next and Enter/Shift+Enter to cycle orphan occurrences.

- Added brief explanations for Machine Profile tool-change and extra-station timings, including a turret-station example.

- Split Machine Profile settings into Machine and Timing tabs, added editable custom M-code durations and a Requires semicolons formatting default, and removed the source-path line. Chronoblade's timing Edit action now opens the machine's Timing tab.

- Added shared indirect macro reads and assignments (`#[#100]`, `#[#100+1]`, and nested references) for motion analysis, tool expressions, Trace, and Decomposition.

- Added KAIJU Machine Profile beside G-code Profile in the editor context menu, with reusable machine settings, copying from existing profiles, a selectable default, and saved per-program selection. Profiles combine a G-code profile with machine type, rapid/tool timings, and C-axis wrapping/reset behavior shared by analysis tools.

## [0.6.3]

- Chronoblade adds a per-program Group labels toggle that folds consecutive repeated N-label sections and short repeated label sequences into expandable rows with summed time. Group rows show source label comments, shortening long names with a hoverable ellipsis.

- Vision now shows a faint, closely dotted connector across C-axis cancellation position resets, distinguishing the projection change from G00 travel.

- Estimated G1 C-axis time outside polar interpolation with the conventional one-linear-unit-per-degree controller feed model. Chronoblade reports that feed length for rotary cutting moves; Vision retains physical swept distance.

- Vision, Sense, and Chronoblade now retain the 0-360 C angle after a full signed C/H sweep, so a later absolute C0 does not create a multi-turn return path. The commanded sweep itself remains fully sampled.

## [0.6.2]

- Unified Trace, Decomposition, Vision, Chronoblade, and Macro Hunter under `kaijuNC.trace.maxExecutionSteps`; removed Decomposition's separate step and output-line limits so completed occurrences retain their formatted trace lines.

- Reconstructor now formats motion H values with the selected decimal precision while preserving H tool-length offsets after same-block G43/G44.

- Coloured H words a lighter C-axis purple by default, with bold green for H following a same-block G43/G44 tool-length command.

- Fixed Chronoblade counting `SQRT[...]` macro calculations as tool changes and adding false tool-swap time.

- Coloured C-axis coordinates purple in Chronoblade position cells, matching Vision and editor syntax highlighting.

- Both built-in lathe profiles now default C-axis mode to `M45`/`M46`. Sense shows the active mode until `M46`; that command resets KAIJU's shared tracked C position to `0.000` for subsequent Sense hovers, Chronoblade estimates, and Vision geometry and playback.

## [0.6.1]

- Added the Macro Hunter view icon for when the view is moved out of Explorer.

- Gave Live report updates their own sections in both Vision and Chronoblade Codex guides.

- Aligned KAIJU Codex guide openings, navigation, and tool descriptions; expanded the Reconstructor and Machine Mode guides with workflows, settings, and interpretation limits.

- Expanded the Sense Codex guide with motion and macro hovers, label navigation, tool markers, cursor modal status, settings, and analysis limits.

- Expanded the Orphan Killer Codex guide with definition and reference rules, Alias handling, ignored ranges, and report interpretation limits.

- Expanded the Syntax Codex page with token families, default colours, address expressions, comment scopes, and the distinction between highlighting and validation.

- Revised KAIJU Codex explanations to describe feature behavior while retaining guided quick starts and examples.

- Expanded the Vision Codex guide with Trace, playback, Dual View, tool colours, the marker legend, visibility filters, macro inputs, offsets, and rotary inspection workflows.

- Replaced the combined Codex selection page with a dedicated Rangefinder guide.

- Added a clean three-tool plate showcase example with macro-driven facing and circular-groove loops for Vision.

- Added a dedicated KAIJU Codex guide for Orphan Killer.

- Added a dedicated KAIJU Codex guide for Macro Hunter.

- Massive readme updates

## [0.6.0]

- Added a dedicated KAIJU Codex page for `IF` / `THEN` / `ELSE` / `ENDIF` branches, including nested and inline examples.

- Expanded Vision Dual View's Shared axis selector with horizontal and vertical X/Y/Z orientations, including X vertical as Y-X plus Z-X. Existing X/Y/Z saved Dual View choices retain their horizontal orientation.

- Simplified KAIJU Manage G-code Profiles to one dirty-state-aware **Save profiles** action and a **Use for this program** profile selector. The editor context menu now opens that complete profile list directly, rather than exposing only the two built-in profiles; successful actions persistently confirm their result.

- Fixed NLX-style polar full circles with an omitted zero centre offset, such as `G3 I-6.`, being reduced to a straight fallback in Vision; Sense now also shows active polar interpolation in its cursor modal state.

- Fixed KAIJU Alert applying a stale legacy Diameter X-axis setting to a program automatically identified as Mill, which could incorrectly report valid X-Y arcs as illegal.

- Added an Examples section to KAIJU Codex with direct editor links to all six bundled NC walkthroughs.

- Reworked the NC examples into six commented walkthroughs for Reconstructor, diagnostics and Orphan Killer, syntax highlighting, Vision and Chronoblade, C-axis/polar inspection, and macros with Sense, Macro Hunter, and Alias.

- KAIJU now conservatively detects Mill versus Lathe for unassigned programs when Machine Mode is Automatic, while preserving saved per-program and explicit Settings choices. Confident detections are marked `(Auto)` in the status item; ambiguous code retains the Lathe (Diameter) fallback.

- Added KAIJU Codex: a built-in Markdown guide with a G-code editor context-menu and Command Palette entry, plus practical pages for the main KAIJU tools.

- Added KAIJU Macro Hunter: a persistent sidebar view that follows the editor caret or can pin a source line, showing every loop occurrence, each occurrence's resolved macro state, and a selected macro's full value history.

- Fixed Vision label, tool-change label, and compass text sizing so it remains at its configured CSS-pixel size when changing zoom or toggling Dual View.

- Fixed dark, uneven WebGL path edges and excessively faint playback trails by correcting alpha compositing; solid-line and rapid-dash smoothing now use display-pixel derivatives, and rapid dashes are measured directly in screen space for a consistent pattern across zoom levels.

- Vision now uses a retained WebGL path renderer by default, with a Canvas compatibility fallback. Panning updates the retained geometry during drag and commits labels after release; Vision Play updates its trail on the GPU.

- Fixed Dual View WebGL pan previews so both derived projections move together while dragging, not only after releasing the pointer.

- Moved the Vision grid into a WebGL background pass so it remains visible while panning while preserving its configured program-unit interval at every zoom level.

- Consolidated Vision display and tool/WCS visibility controls into the expanded View panel, removing the separate Visibility panel.

- Fixed Vision WebGL tool colours so boosted CSS HSL palette values are converted to their intended GPU RGB colours instead of falling back to white, including within the generated webview script.

- Fixed KAIJU settings being resolved against G-code resources without an appropriate configuration scope, preventing repeated VS Code warnings during editor decoration updates.

- Hardened KAIJU Vision, Chronoblade, Machine Mode, Orphan Killer, and Warpaint webviews with content security policies.

- Improved Vision navigation and playback performance with cached bounds, indexed visibility and playback lookups, retained drawing surfaces and path chunks, deferred tooltip formatting, and batched label-cache preparation; geometry detail and playback cadence are preserved.

- Fixed Vision Dual View using different real-world scales for its two panes at the same zoom percentage.

- Fixed Vision playback showing the C-axis position for programs that use H but never command C.

- Matched Vision's C-coordinate hover and playback colour to the editor's C-axis purple.

- Vision now includes resolved C angles in endpoint labels, merged-node summaries, and hover details, retaining C on subsequent moves.

- Fixed physical C-axis paths being skipped with the actual Lathe Radius and Lathe Diameter machine profiles.

- Vision now draws physical lathe C-axis sweeps, including full turns and simultaneous linear moves, with radius/diameter conversion and authored C labels; rotary timing remains unknown.

- KAIJU Vision: Dual View now derives its two projections from one shared X, Y, or Z axis, rather than allowing two independently selected planes.

- Fixed decimal G words such as G12.1 and G1.0 not receiving their G-code syntax scopes.

- Added shared lathe polar-interpolation handling for G12.1/G13.1, including C-axis face paths and sampled arcs in Vision and Chronoblade.

- Vision merged nodes can now pin a scrollable list of their combined entries on click.

- Added an optional program-unit background grid and size field to Vision's Visibility drawer.

- Updated Orphan Killer with the current compact report layout and an optional per-program Live refresh mode.

- Chronoblade N-label rows now show their section time in Time and the inclusive running value in Total.

- Fixed the FANUC / ISO lathe feed-revolution status and motion word to use G99 instead of G95.

- Fixed Vision playback showing G46 compensation as a flow dot instead of the compensation colour.

- Fixed Vision endpoint and cycle labels continuing to show source lines when Trace output is selected.

- Fixed unresolved GOTO target diagnostics being skipped for spaceless targets such as `GOTO110`.

- Fixed Q words with bracketed macro expressions, such as `Q[#101]`, not receiving Q syntax coloring.

## [0.5.2]

- Vision Live refreshes now retain the current plane's pan and zoom viewport.

- Vision's Offsets panel now has a per-program Assumed start position, defaulting to G53 X0/Y0/Z0, with a coordinate-frame selector for the pre-program physical tool location.

- Fixed Vision retaining a previous coordinate frame's raw axis value after a WCS change; subsequent single-axis moves now preserve the physical positions of their omitted axes.

- Vision now exposes Offsets and Macro directly at the top level without an intermediate Data menu; its G53-G59 coordinate-frame panel immediately recalculates toolpath placement after committed axis or Ref. changes while keeping labels and reported positions in their authored coordinate system, and provides one Ref. radio selection plus independent Show axes controls, both defaulting to G53.

- Vision now reads G53 destinations directly from authored axis words; the obsolete G53 preview-coordinate settings were removed.

- Vision disables and visually mutes the selected coordinate-reference row's X/Y/Z fields, and rebases all offsets when Ref. changes so the chosen frame remains X0/Y0/Z0 without moving toolpath relationships.

- Fixed Vision coordinate-frame transitions so G53 moves start in the prior work frame and end at their authored machine-coordinate target.

- Added universal nested `IF [...] THEN` / `ELSE` / `ENDIF` execution tracing, including selected inline actions, so Trace-backed Vision, Chronoblade, and Decomposition exclude non-taken branches.

- Chronoblade now defaults its Motion selector to Trace for programs without a saved mode selection.

- Added the `kaijuNC.gCodeDialect.defaultProfile` setting for programs without a selected controller profile. It defaults to FANUC / ISO and also accepts DMG MORI or a custom profile ID.

## [0.5.1]

- Added a Settings-backed G-code profile editor with separate mill and lathe keybinding tables for custom controller profiles.

- Hardened the shared Meta architecture: Decomposition now formats the single shared execution stream, protected-text and macro-assignment parsing have one owner, Tool Model uses the shared macro evaluator, and controller-profile spellings now flow through Chronoblade, Vision, and Sense presentation.

- Added a future-extensible G-code rebinding layer with canonical movement and modal operations, companion-word rules, separate mill/lathe keybinding tables, and per-program `FANUC / ISO` and `DMG MORI` profiles. Conflicting assignments leave the previous operation unbound. DMG MORI turning now interprets `G98` as feed/min and `G99` as feed/rev, while mill canned-cycle meanings remain separate.

- KAIJU Machine Mode is now saved per program in workspace state. Its Mill, Lathe (Radius), or Lathe (Diameter) profile drives Chronoblade, Vision, Sense, and Alert for that program; the existing Settings value is the fallback for unassigned programs.

- Fixed CSS cycle-time estimates so `D` words, including `DO` loop syntax, no longer overwrite the RPM limit established by `G50 S...`.

## [0.5.0]

- Added independent KAIJU Vision default-plane settings for Mill, Lathe (Radius), and Lathe (Diameter). Vision now defaults to Z-X for lathe modes.

- Added Chronoblade Trace/As-written motion, Source/Trace line identifiers, and a saved Live refresh control. Chronoblade now reuses the shared execution stream and formatted Trace-line mapping used by Vision.

- Matched KAIJU Vision's Trace-warning colour to Chronoblade's theme warning colour.

- Compacted Chronoblade's top controls into aligned timing, Trace-selector, and display-toggle columns, reducing unused space above the report table.

- Made Chronoblade's report table fill the remaining panel height.

- Added reusable Chronoblade timing profiles, a saved per-program Profile selector with a bare-bones profile editor, and custom M-code timing rows that contribute to Other.

- Simplified the KAIJU Chronoblade report header by removing redundant range, source-file, whole-program, selection metadata, and the duplicate in-panel title.

- Removed Chronoblade's obsolete Send Whole Program and Send Selection buttons.

- Moved Chronoblade timing guidance into hover tooltips for its G0 rate, G0 summary, tool-swap time, and extra-station time.

- Compacted Chronoblade's timing controls and display toggles into side-by-side vertical stacks with concise labels and explanatory hover text.

- Fixed Chronoblade's compact toggle layout so checkbox labels no longer wrap into fragments and both control columns align at the top.

- Moved Chronoblade's summary cards beside its controls in a two-row grid, and added Cutting distance plus an `Other` time placeholder.

- Moved Chronoblade's equal-width, non-wrapping summary cards to the left of its timing controls and shortened their minute notation to `m`.

- Tightened Chronoblade's timing-input label column so its value fields no longer drift away from their labels.

- Reduced Chronoblade's top webview inset to a minimal 2px.

- Added compact KAIJU Vision playback with a classic Play control, automatic and manual execution traversal, a five-line Source/Trace context view, a dockable right-side macro list with Number and Recently updated sorting, and a non-clipping Value column. Macro values default to three decimal places, retaining an explicitly assigned precision up to six; the new `kaijuNC.vision.playbackMacroSignificantFiguresOnly` setting trims insignificant zeroes instead. Geometry fades based only on completed motions. Playback opens frozen at its first event, changes the compact far-right Play action to red Stop, and returns to ordinary Vision when stopped; Live stays an independent horizontal refresh control, and the zoom readout sits beside the G0/G1 legend. Its Trace snapshot never re-evaluates while scrubbing or accepts Live refreshes. Its current-position dot uses motion, tool, macro, M-command, spindle, compensation, or dark-blue flow colours, all included in Vision's persistent legend. Added a bottom-of-view playback Position strip that retains every source-used axis.

- Added source-editor navigation from KAIJU Vision playback: clicking a Source or Trace context line reveals and selects its authored G-code line.

- Fixed KAIJU Vision playback's current-position dot so combined spindle blocks such as `G96 S[#139] M04` use the red spindle colour instead of the light-blue M-command colour.

- Changed KAIJU Vision's machine-mode plane default to X-Y for mill and X-Z for lathe, and reset the active program's saved Vision plane when its machine mode changes.

- Fixed fresh KAIJU Vision reports falling back to X-Y when no per-program plane had been saved; mill now opens in X-Y and either lathe mode opens in X-Z as configured.

- Improved large-program responsiveness: passive KAIJU Trace runs no longer create rendered per-occurrence execution records during file opening. The full trace remains available on demand for Vision and Playback, while Trace health and Sense macro history remain current.

- Fixed KAIJU Alert causing long file-open stalls on milling programs by validating every explicit arc in one forward modal-state pass instead of replaying the program from the beginning for each source line.

- Added `kaijuNC.alerts.illegalArcs.tolerance`, defaulting to `0.001` program units, so small centre-offset and R-radius rounding differences do not appear as illegal-arc errors.

- Fixed KAIJU Chronoblade exhausting memory on large programs by virtualising its report table. It now renders only the visible rows while preserving scrolling, N-label collapse controls, accumulated totals, and display toggles.

- Added a saved KAIJU Vision Live toggle that refreshes the open report after its source program's Trace recompiles. If a new Trace cannot be used, Vision keeps the last usable report and shows a hoverable Live warning that it is not current.

- Added Apply and Reset to defaults actions to KAIJU Vision's Data > Offsets panel, matching the Macro values panel and removing saved per-program offsets on reset.

## [0.4.0]

- Added saved per-program KAIJU Vision controls and a Macro values drawer for saved missing initial values or optional header-initialisation overrides.

- Removed Warpaint and its on/off toggle from the editor context menu while its authoring workflow is being reconsidered; its Settings option and decoration module remain available.

- Fixed KAIJU Trace's status-bar indicator failing to appear because its synchronous running-state notification could recursively restart the trace.

- Improved KAIJU Vision node data so Source-line mode preserves authored macro expressions, while Trace-line mode shows the exact unique Decomposition output line number and fully substituted instruction for each execution occurrence; changing the line-data toggle now refreshes cached node tooltips immediately.

- Added KAIJU Vision Trace motion with saved per-program macro inputs, safety warnings, Trace/As-written motion selection, and source/trace node-line inspection; hid the redundant bottom motion table.

- Added Ctrl/Cmd-click macro navigation in the G-code editor, targeting the Alias-style source line when one exists.

- Clarified KAIJU Sense macro hovers by showing the Alias-style variable name separately from its first static assignment and resolved startup value.

- Added KAIJU Trace: a debounced passive macro execution cache with loop/GOTO traversal, assumed-zero input reporting, a right-side health status item, and first-five/last-five loop values in KAIJU Sense macro hovers.

- Added an optional Kaiju Alert error for explicit `G2`/`G3` arcs that have definite geometric errors, controlled by `kaijuNC.alerts.illegalArcs.enabled`.

- Improved KAIJU Chronoblade's compact report table with centered minimum-width Line and Code columns, a tighter Spindle/RPM layout, `-` for unknown times, no unknown-time warning banner, and a single fixed-RPM value instead of a redundant range.

- Added collapsible N-label sections to KAIJU Chronoblade reports with accumulated time through each section.

- Added Chronoblade report toggles and settings for significant-figures display and hiding zero-time label sections, with zero-time sections hidden by default.

- Fixed KAIJU Vision merged nodes so ordinary endpoint dots no longer paint over a semantic marker at the same position.

- Removed KAIJU Vision's inactive Send Whole Program and Send Selection controls, and added a Legend toggle that keeps the complete semantic-marker legend visible.

- Added an `AGENTS.md` architecture guide and module-responsibility documentation for KAIJU.NC features and shared Meta capabilities.

- Added Decomposition defaults from initial macro comments with trailing numeric braces, such as `(#109 Tool life counter 5 {0})` for `#109 = 0`.

- Fixed KAIJU Alias parsing so trailing curly-brace annotations such as `{0}` do not become part of a generated alias name.

- Improved KAIJU Decomposition trace notes with concise syntax-colored `/assignment`, `/comparison`, and `/flow` comments that show resolved macro values, evaluated comparisons, results, and conditional bodies.

- Added `kaijuNC.sense.modalNames` so verbose KAIJU Sense status-bar modal labels can be overridden per code.

- Expanded the KAIJU Sense status-bar modal readout with profile-aware mill and lathe labels for distance, units, arc-centre distance, canned cycles and return mode, compensation, tool length, extended work offsets, path control, rotation, scaling, spindle state, coolant, and lathe cycles/axis programming.

- Added `AND` support to KAIJU Decomposition compound conditions such as `IF[[#105 NE 1.000] AND [#105 NE 2.000]] THEN #3000 = 1.000`.

- Fixed KAIJU Sense macro hovers so comment-only macro names like `(#105 = previous removed depth [mm])` or `(#105 previous removed depth [mm])` still appear when the macro value is unresolved.

- Fixed KAIJU Chronoblade CSS timing at X0 so centerline moves use the active RPM limit instead of reporting unknown time.

- Fixed KAIJU Chronoblade rapid and dwell rows so they no longer display the modal cutting feedrate, and counted `G04` dwell time separately from cutting time.

- Improved KAIJU Vision performance for dense programs by drawing toolpaths and arrows on batched canvas, virtualizing the motion table, caching projected geometry, caching merged labels by zoom bucket with a configurable 128 MB default cache, viewport-culling overlays, removing SVG export, and sampling only curved moves.

- Fixed KAIJU Vision's label toggle so it also hides merged label text, renamed it to Labels, and added an Endpoints toggle for hiding endpoint dots without hiding toolpaths.

- Added KAIJU Vision endpoint marker colors for program ends, optional stops, spindle speed changes, compensation/offset changes, and compensation cancels, including configurable larger split-color markers and a hover legend for semantic endpoint colors.

- Changed KAIJU Vision to fill the available viewer space without forcing a square viewport, with marker and label sizing based on viewer height.

- Added configurable KAIJU Decomposition execution and output limits with `kaijuNC.decomposition.maxExecutionSteps` and `kaijuNC.decomposition.maxOutputLines`.

- Added an optional Kaiju Alert error for adjacent math operators such as `1.00*-2.00`, controlled by `kaijuNC.alerts.adjacentOperators.enabled`.

- Changed KAIJU Vision tool-change markers and merged-marker legend slices to use the same neon lime color as T-code syntax highlighting.

- Added KAIJU Warpaint for live, per-file section coloring from N-label ranges such as `10-100, 200-300`, with named colors, per-section enable toggles, priority ordering, `Copy From...`, optional soft background tinting, overview-ruler markers, and compact gutter markers that combine the active tool with the top two matching Warpaint sections.

- Added a bottom right-click KAIJU Quick Toggles submenu for Warpaint and out-of-order N-label alerts.

- Added `Ctrl+Alt+W` / `Cmd+Alt+W` for KAIJU Warpaint and `Ctrl+Alt+Shift+W` / `Cmd+Alt+Shift+W` for toggling Warpaint.

- Moved the main KAIJU editor right-click commands into their own top context-menu section instead of sharing VS Code's navigation group.

- Added Warpaint panel actions for creating a new top-priority paint named from the selected N-label range, or appending the current selection to an existing paint.

- Changed new KAIJU Warpaint sections to start with seeded program-specific colors instead of reusing the same default color each time.

## [0.3.0]

- Fixed syntax highlighting for compact CNC blocks without spaces, such as `N10G00X200.000Y200.00S3000M03`, using the same letter-plus-value boundaries recognized by KAIJU Reconstructor.

- Made KAIJU Decomposition traces close without prompting to save their temporary contents.

- Added Ctrl+Click navigation and a small hover hint for `GOTO` label targets.

- Removed duplicate decoration text from `GOTO` target hovers so they only show the target information.

- Tightened GOTO label-reference hover highlights so they clear sooner without changing VS Code's normal hover appearance delay.

- Updated KAIJU Decomposition manual-input prompts to include the alias/comment label for unknown macros, such as `#101 - input start diameter`.

- Fixed KAIJU Decomposition so later uses of a macro assigned by the program do not prompt for manual input just because the assigned expression could not be reduced.

- Fixed KAIJU Decomposition `GOTO` resolution so leading-zero labels and targets like `GOTO 091` and `N91` match consistently.

- Fixed KAIJU Decomposition macro-expression evaluation so CNC-style leading-zero numbers like `00.50` work inside larger expressions.

- Fixed macro-expression evaluation so compact binary operators like `32.500 +32.0` remain intact during numeric normalization.

- Added a KAIJU Syntax error for `GOTO` targets that do not have a matching `N` label.

- Added inline reference decorations after `N` labels targeted by `GOTO` statements.

- Added KAIJU Sense hover details and amber line highlighting for `GOTO` label references.

- Added a left-side KAIJU Sense cursor-state status bar readout backed by modal-code definitions, with verbose labels like `G00 (Rapid)` / `M08 (Coolant on)` or compact codes like `G00 M08`.

- Added optional syntax-style colors for the KAIJU Sense cursor-state status bar.

- Added an `Alias: On` / `Alias: Off` / `Alias: Mixed` right-side status bar indicator for KAIJU Alias mode.

- Added optional colors for the right-side machine-mode and alias-mode status bar indicators.

- Added a Kaiju Alert error for mixed KAIJU Alias mode when alias macros and their original numeric macros are both used in one document.

- Added a Kaiju Alert error for undefined KAIJU Alias names like `#ap_5` when no matching alias definition exists before the first G/M block.

- Delayed undefined KAIJU Alias errors until typing pauses so partial alias names do not stay flagged mid-edit.

- Added a non-blocking KAIJU Alert warning when an existing `GOTO` target stops being forked after duplicate `N` labels are reduced to one, with formatted details available from the alert.

- Expanded the comment-bracket Kaiju Alert so separate comment pairs like `()()` are warned alongside nested pairs like `(())`.

- Added a right-side configured machine-mode status bar indicator for Mill, Lathe - Radius, and Lathe - Diameter.

- Added KAIJU Rangefinder for selecting current tool ranges, picked tool ranges, N-label spans, and the current N block.

- Added a `Ctrl+Alt+F` / `Cmd+Alt+F` shortcut for KAIJU Rangefinder.

- Clarified KAIJU Decomposition as a readable execution trace for inspecting and debugging macro-driven G-code, not verified machine-ready output.

- Added shared human-display decimal formatting with configurable minimum and maximum decimal places, defaulting to three.

- Added an experimental syntax-colored KAIJU Sense hover value mode for testing; it is currently less readable than the default compact hover.

- Added `N` label separator rows to KAIJU Chronoblade reports so program position is easier to follow.

- Added `N` label separator rows to the KAIJU Vision motion list.

- Added per-`N` label section totals to KAIJU Chronoblade label separator rows.

- Added narrow tool-color marker columns to the KAIJU Chronoblade and KAIJU Vision webview lists.

- Kept KAIJU Chronoblade label section totals focused on `Total: <time>` without appending unknown-row text.

- Showed `Tool change` in webview distance columns for tool-change rows instead of a generic unknown value.

- Showed zero-distance motion rows as `0.00` in webview distance columns instead of a generic unknown value.

- Added `kaijuNC.vision.zoomStep` and `kaijuNC.vision.wheelZoomStep`, defaulting KAIJU Vision zoom controls to larger steps.

- Added a small dark outline to KAIJU Vision endpoint labels so they stay readable over path lines.

- Increased the default KAIJU Vision endpoint/start label font size.

- Brightened and strengthened KAIJU Vision's tool-color path strokes while leaving the shared tool decoration colors unchanged.

- Added experimental KAIJU Vision endpoint label avoidance with connector lines, defaulting off while the layout behavior is still being tuned.

- Added KAIJU Vision tool-change markers with under-layer green dots and gutter-colored tool transition labels.

- Added right-click KAIJU Machine Mode commands for Mill, Lathe (Radius), and Lathe (Diameter), with matching Chronoblade/Sense/Vision X-axis settings and motion-analysis feed defaults.

- Added Kaiju Alert checks for duplicate and out-of-order `N` sequence numbers, each with its own setting.

- Fixed S-code syntax highlighting so decimal spindle values like `S665.000` are colored as one complete S word.

## [0.2.0]

- Added `{...}` as a nested parenthesis-comment highlight style with color `#708E9C`.

- Renamed KAIJU diagnostic hover source text from `Powerful GCode` to `Kaiju Alert`.

- Updated macro variable hovers to use the same `KAIJU Sense` title style as motion hovers.

- Added a warning for nested parenthesis comments such as `((NOTE))`, and made KAIJU Reconstructor convert the inner layer to square brackets.

- Added `kaijuNC.alerts.nonAscii.enabled`, defaulting on, to warn about non-ASCII characters that some lathe controls may not read reliably.

- Added separate highlighting for parenthesis comments that start with `(=`.

- Added `KAIJU Decomposition`, a right-click temporary-file view that flattens resolvable macro expressions and simple macro control flow while prompting for manual values when the source is non-deterministic.

- Added `kaijuNC.decomposition.comparisonTolerance` for KAIJU Decomposition macro comparisons.

- Added `KAIJU flow` comments to Decomposition output when jumps, conditionals, or loops affect the flattened path.

- Made KAIJU Decomposition format its temporary output with KAIJU Reconstructor.

- Added `KAIJU Sense` motion hovers for `G0`, `G1`, `G2`, and `G3`, combining the old Chronoblade timing hover with path geometry details.

- Added Sense geometry details for linear moves, including axis deltas and angle from the X axis.

- Added Sense geometry details for arcs, including direction, plane, center, radius, sweep degrees, circle length, and endpoint deltas.

- Added `KAIJU Vision`, a right-click 2D SVG path preview for whole programs or selected sections with `X-Z`, `X-Y`, and `Z-Y` plane views.

- Added KAIJU Vision fit/zoom controls and a compact positive/negative axis compass.

- Added KAIJU Vision path direction arrows and compact stacked endpoint labels with finishing line numbers.

- Added a KAIJU Vision start-point marker and anchored endpoint labels so tags stay aligned to their points.

- Added `kaijuNC.vision.g53.x`, `kaijuNC.vision.g53.y`, and `kaijuNC.vision.g53.z` so KAIJU Vision can place `G53` machine-coordinate moves at configured preview coordinates.

- Added a KAIJU Vision page toggle for coloring path lines with the same tool colors used by gutter tool decorations.

- Extracted shared tool range and color logic into `MetaToolModel.js` so motion analysis no longer depends on the Sense gutter decoration module.

- Added KAIJU Vision mouse-wheel zoom, drag panning, configurable line thickness, configurable arrow size, and a locked eight-row result table.

- Added a KAIJU Vision toggle for dashed zero reference lines.

- Made the KAIJU Vision viewport and SVG coordinate view square so paths keep a consistent visual scale.

- Made KAIJU Vision paths, arrows, endpoint labels, and compass stay screen-sized while zooming, and removed the framed viewer background.

- Added `Save SVG` export from KAIJU Vision.

- Added `kaijuNC.vision.plane`, `kaijuNC.vision.xAxisMode`, `kaijuNC.vision.g53.x`, `kaijuNC.vision.g53.y`, `kaijuNC.vision.g53.z`, `kaijuNC.vision.xyOrientation`, `kaijuNC.vision.xzOrientation`, `kaijuNC.vision.zyOrientation`, `kaijuNC.vision.cssSurfaceSpeedUnit`, `kaijuNC.vision.samples`, `kaijuNC.vision.compactPanelWidth`, `kaijuNC.vision.lineThickness`, `kaijuNC.vision.arrowSize`, `kaijuNC.vision.endpointSize`, `kaijuNC.vision.startPointSize`, `kaijuNC.vision.labelFontSize`, `kaijuNC.vision.labelOffset`, `kaijuNC.vision.compassSize`, `kaijuNC.vision.compassOffsetX`, `kaijuNC.vision.compassOffsetY`, and `kaijuNC.vision.rapidRate`.

- Renamed the shared Chronoblade analysis module to `motionEngine` so Sense and Chronoblade can reuse the same motion state, geometry, and timing logic.

- Fixed X-Z arc handedness so `G2` displays clockwise in the default lathe-style Vision orientation.

- Fixed KAIJU Vision diameter-mode drawing so X-Z fillets use physical X travel while endpoint labels keep programmed X coordinates.

- Fixed KAIJU Vision so `G10` coordinate-setting lines are not drawn as modal motion or used as tool-position updates.

- Fixed KAIJU Sense linear angles in diameter X mode so they use physical X travel instead of programmed diameter delta.

- Added a diagnostic error for address words accidentally placed inside bracket expressions, such as `[F#121 * 0.600]`.

- Added a right-click `KAIJU Chronoblade` cycle-time report webview with whole-program and selection sends, `G0` rapid timing, tool swap timing, and per-line motion/tool rows.

- Added `kaijuNC.chronoblade.compactPanelWidth` so the Chronoblade report width can be configured separately from Orphan Killer.

- Added `kaijuNC.sense.enabled`, `kaijuNC.sense.xAxisMode`, `kaijuNC.sense.cssSurfaceSpeedUnit`, `kaijuNC.sense.samples`, and `kaijuNC.sense.rapidRate` for the new KAIJU Sense hover.

- Added `kaijuNC.syntax.toolDecorations.enabled` so tool-range gutter markers can be toggled from the new Syntax settings category.

- Added `kaijuNC.format.leadingWhitespace` and `kaijuNC.format.softTabSize`, defaulting to preserving leading tabs and full 4-space soft-tabs while removing stray leading spaces and still auto-indenting `WHILE`/`END` blocks using the detected indent style.

- Fixed `KAIJU Reconstructor` operator spacing for named alias macro math, such as `#foo-#bar`.

- Fixed `KAIJU Reconstructor` tool-code normalization so `T9` becomes `T09` without assuming a lathe-style `T0909` offset.

- Fixed `KAIJU Reconstructor` spacing around `H` tool-length offset words so lines like `G43 Z4.H2` can format correctly.

- Split extension settings into Reconstructor, Alias, Orphan Killer, Sense, Vision, and Chronoblade categories in the VS Code Settings UI.

- Split Chronoblade into shared motion analysis, Sense hover, and webview modules so calculation changes flow through both UI surfaces.

## [0.1.1] - 2026-05-20

- Finished the `KAIJU Chronoblade` naming pass in user-facing hovers, settings descriptions, and documentation because it sounds way cooler.

- Fixed `KAIJU Chronoblade` estimates for lathe arcs that use incremental `U/V/W` axis words and `R` radius arcs instead of absolute `X/Y/Z` endpoints with `I/J/K` centers.

- Added `KAIJU Chronoblade` warnings when a motion endpoint or feed expression cannot be resolved, so unresolved macros no longer look like silent zero-distance moves.

- Fixed macro expression resolution so hover values and Chronoblade estimates can follow alias macros inside dependent expressions and Fanuc math functions.

- Fixed macro hover lookup so aliases created by `KAIJU Alias`, such as `#op1_plane`, resolve back to their numbered macro definitions.

- Fixed missing-decimal warnings so named alias macros like `#r1_2_trigon` are not mistaken for address values.

- Added `kaijuNC.alias.caseSensitive`, defaulting to case-insensitive alias matching so uppercased aliases can still be toggled back to numeric macros.

- Fixed `KAIJU Reconstructor` so named alias macros like `#part_od` keep their original casing while code is normalized.

- Added `kaijuNC.orphanKiller.ignoredMacros` so Orphan Killer can ignore page-range style macro lists like `100, 123, 3000-4000`; it defaults to `1001-`.

- Added highlighting for `H` milling height/tool-length offset codes, using a softer green companion color to `T` codes.

## [0.1.0] - 2026-05-19

- Initial release of KAIJU.NC.

- Fixed zero-padded cutting moves like `G01`, `G02`, and `G03` so they keep the yellow motion-code highlight.

- Added `KAIJU Chronoblade` hover estimates for `G1`, `G2`, and `G3` moves.

- Added best-effort compact editor group sizing for the `KAIJU Orphan Killer` side panel, with a configurable target width.

- Tightened the `KAIJU Orphan Killer` report layout so the macro/name/line columns use compact content-based sizing.

- Added a `Name` column to `KAIJU Orphan Killer` results when a macro has an alias/comment name.

- Fixed `KAIJU Orphan Killer` so aliases created by `KAIJU Alias` are matched back to their numeric macro definitions.

- Disabled VS Code default color decorators for `gcode` mode so macro variables like `#100` are not treated as fallback CSS colors.

- Associated supported NC/G-code file extensions with `gcode` mode by default so color decorators stay disabled across those file types.

- Fixed tool-range decorations when tool calls use aliases created by `KAIJU Alias`.
