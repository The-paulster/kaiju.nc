# KAIJU.NC Roadmap

KAIJU targets FANUC-style controls. Support for other controls is added when
someone with the machine can help verify it.

Stages are in intended order. Sizes: **S** small, **M** medium, **L** large.

## 1. Quick wins

- [x] Codex page for Quick Toggles (S)
- [x] GitHub/store page invitation to help make KAIJU work with other machines (S).
  Ask for the control model, a sample program and manual references.
- [x] Sticky Scroll showing the current tool and N code (S)
  - Optional, and off by default.
  - An N line just before a tool change belongs to the new tool.
- [x] N map (M): a tab showing N blocks and the jumps between them
  - One box per N block: comment, tool, lines and how often it ran. Each `GOTO`
    shows its condition and how often it was taken.
  - Forward jumps, loops back and jumps not taken look different. Missing targets
    are red. Computed jumps show where they went.
  - Click to go to the code; the box at the caret is outlined. Hover to show only
    connected blocks. **Only what ran** hides the rest.
  - Repeats stay one box and one arrow with a count. Nested loops also show the
    count per pass.
  - If Trace stops early, show `250,000+` and where it stopped, and mark the
    affected blocks *not reached*, not *never ran*.
  - Fold numbered lines that have no jumps or comments.
- [x] Macro Hunter column for the change from the previously executed line (S).
  Label it separately from the existing red/green, which compares with the
  previous occurrence of the same line.

## 2. Reference returns and axis reset

- [x] `G30`, then `G27`/`G29` (S–M). `G27` is drawn but not checked.
- [x] Lathe `G50` axis reset (S–M)
- [x] `G50 U W` adds to the current position (FANUC B-64484EN/03, p. 158), and the
  `G28`/`G30` intermediate point moves with a new work offset (p. 149)
- [ ] Check in a FANUC manual: `G50 X Z S` in one block (S). Not in B-64484EN/03.

## 3. Sense

- [x] Audit Sense hovers and the Sense bar for accuracy (M), before the redesign
- [x] Redesign the Sense bar (M)
  - Every code follows the machine's bindings.
  - Names are set beside each keybinding. `kaijuNC.sense.modalNames` still names codes
    the machine has no name for.
- [x] Hover definitions for codes (M): what the code is on this machine and a Codex link
- [x] The unit of `G96 S`: m/min or feet/min, set by the machine builder (FANUC
  B-64484EN/03, p. 187)

## 4. Usable macros per machine

- [x] List which macros can be used as variables, in the machine profile (M)
  - Format: `1-33, 100-199, 500-999, 1001-`
  - Alert warns about macros outside the list.
  - Blank means no check.

## 5. Subprograms and macro calls

- [x] `M98` (L): N blocks in the same program, then programs in the current file,
  then files in the same folder by O-number
- [x] `M98 Q` starts, and repeats, at that N number, with parameter 6005 bit 0 on (FANUC
  B-64484EN/03, p. 277)
- [x] `M98 P31000` without `L` is O1000 three times on FANUC (p. 274-275), and with the
  FANUC presets
- [x] `G65` with local scope for `#1`–`#33` (M). A missing program is skipped with
  a warning.
- [ ] Check in a FANUC manual whether each `G65 L` pass starts with the same
  arguments (S). B-64484EN/03 doesn't say (p. 457-461).
- [x] `G66`/`G67` modal macro calls, and `G66.1` (M)
- [x] System variables in macro programs (M): modal codes (`#4001`…) and positions
  (`#5001`…)
- [x] `G66` keeps its local macros between calls (FANUC B-64484EN/03, p. 465), and `#5041`
  is the work position with tool compensation (p. 421)
- [ ] Check the lathe `#4001`… groups against FANUC's G-code list (S)
- [x] Work offsets as macros (S–M): reading and writing `#5221`… and `#5201`…
- [x] Ctrl+click a call to open its subprogram (S)
- [x] `#5221`… go by the control's axis numbers: first axis, second axis (FANUC
  B-64484EN/03, p. 425-426)
- [ ] Check in a FANUC manual when a new offset takes effect (S). Not in B-64484EN/03.
- [x] Show calls in the N map (S)
- [x] Subprogram folder per machine (S): searched after the file and its folder, for
  stand-ins for macros in the control
- [x] `G31` skip move (S): a feed move for its own block, drawn to its end
- [x] Where the probe touches (S): `(TOUCH [@-3.2])` or `(TOUCH {-3.2})` in the `G31`
  block stops the move and sets `#5061`…
- [ ] Starter stand-ins for probing cycles (S), once the probe's manual is here
- [ ] Check `#5061`… on the machine (S), once the probes are here
- [ ] Check in a FANUC manual whether `F` in a `G31` block is kept (S). B-64484EN/03 doesn't
  say (p. 115).

## 6. Canned cycles

Each version of a cycle has its own entry, stating its control, manual, section
and confidence, and is tested against an example from that source. Unchecked
cycles are marked as less certain.

- [x] Source and check the FANUC mill cycles (M): there are 12, from the 0i-F mill manual,
  B-64604EN-2/01, p. 38-70. All are simulated, with `G91` and `K`/`L` repeats.
- [x] A source with its page on every cycle page in the Codex
- [ ] Mill cycles in the G18/G19 planes (S)
- [ ] Mitsubishi's waits in `G73` and `G86` (S)
- [x] Lathe `G70`–`G76` (L): FANUC, Haas, Mitsubishi, Mazak, Syntec, Centroid, Mach4, EMCO
- [x] Fagor lathe `G60`–`G63` and `G81`–`G89`; LinuxCNC and grblHAL `G76`
- [ ] Fagor `G66`, `G68` and `G69`, LinuxCNC `G70`–`G72`, and NUM's lathe cycles, which need two-letter words (M)
- [x] Lathe drilling, `G80`–`G89` (M)
- [x] Lathe `G90`, `G92` and `G94` cycles in G-code system A (M), and in B and C

Before each group, write a short checklist of questions to look up in the
machine's manual.

## 7. Vision

- [x] Two-way linking (M): click a move to jump to its line, or put the caret on
  a line to highlight its moves. For looped lines, show every pass faintly and
  the selected occurrence brightly.
- [x] Section filter (M): **Isolate** for the lines selected in the editor, or
  the caret's N block. Works in Source and Trace modes. (N blocks nested under each
  tool were tried; the list doesn't scale.)
- [x] Real-time playback using Chronoblade times, with speed control (M). Moves
  with unknown time take one step.

## 8. Circle/helix helper

**KAIJU Coil**: describe the shape and KAIJU writes the code. Fields accept
numbers, macros or expressions. KAIJU adds no macros of its own.

- [x] Circle, arc, helix and spiral, with CW/CCW and a preview (M)
- [x] Solver: enter any valid combination and it fills in the rest (M)
- [x] Previous and next lines, tangent at either end, or the line out at any angle (M).
  Worked-out words follow the macros, with `SIN` and `COS` where needed.
- [x] Circle-milling feed compensation for the tool-centre path (S)
- [x] Absolute or incremental, and any plane
- [x] Blocks that can be edited again later. Their values are in the opening comment; if
  the lines no longer match it, Coil leaves them alone and says so.
- [x] Plain lines, or a `WHILE` loop with the user's own macro and a free `DO` number
- [ ] Try the written code on a machine

## 9. C axis and mill-turn

One lathe profile changes mode as the program runs; there is no separate
mill-turn mode.

- [x] `G7.1` cylinder mode and cylinder view (L)
- [x] Live-tool spindle tracking (M)
- [x] Show the current mode in Sense and Vision: turning, live tool, C-axis, polar or
  cylinder (S)
- [ ] Check in the machine's manual: `M13`/`M14`, whether `M05` stops the live tool, and
  feed per revolution with it (S)
- [x] `G07.1` arcs take `R`, never `I`, `J` or `K` (FANUC B-64484EN/03, p. 67)
- [ ] Check in a FANUC manual which feed comes back after `G07.1` (S). Not in B-64484EN/03.

## 10. Warpaint strip-down

- [x] Remove sections, the editor panel and the command (M). Warpaint draws only
  the tool stripes, which look the same as before.

## 11. Japanese translation

- [x] Commands and settings (M)
- [x] Menus, reports, hovers and alerts (L)
- [ ] Have a Japanese-speaking machinist read it (M)

The Codex stays English.

## 12. Restore outline

- [x] VS Code's Outline always lists the tools and N codes; the sticky setting only
  pins them (S)

Deferred:

- [x] Convert `macrohunter_demo.gif` and `vision_demo.gif` to animated WebP (S)


