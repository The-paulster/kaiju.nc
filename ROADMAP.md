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
  - The same switch also fills VS Code's Outline and Ctrl+Shift+O.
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

- [ ] `G30`, then `G27`/`G29` (S–M)
- [ ] Lathe `G50` axis reset (S–M). Mill `G92` already works; lathe `G50` is only
  read as a spindle limit.

## 3. Sense

- [ ] Audit Sense hovers and the Sense bar for accuracy (M), before the redesign
- [ ] Redesign the Sense bar (M)
  - Every code follows the machine's bindings. Some are still fixed, including
    `G20`/`G21`, `G40` and `G33`.
  - Names are set beside each keybinding, replacing `kaijuNC.sense.modalNames`.
- [ ] Hover definitions for codes (M): what the code does on this machine, its
  words and a Codex link

## 4. Usable macros per machine

- [ ] List which macros can be used as variables, in the machine profile (M)
  - Format: `1-33, 100-199, 500-999, 1001-`
  - Alert warns about macros outside the list.
  - Blank means no check.

## 5. Subprograms and macro calls

- [x] `M98` (L): N blocks in the same program, then programs in the current file,
  then files in the same folder by O-number
- [ ] Check `M98 Q` and older FANUC `P31000` numbers in a FANUC manual (S)
- [x] `G65` with local scope for `#1`–`#33` (M). A missing program is skipped with
  a warning.
- [ ] Check in a FANUC manual whether each `G65 L` pass starts with the same
  arguments (S)
- [x] `G66`/`G67` modal macro calls, and `G66.1` (M)
- [x] System variables in macro programs (M): modal codes (`#4001`…) and positions
  (`#5001`…)
- [ ] Check in a FANUC manual: whether `G66` keeps its local macros between calls, the
  lathe `#4001`… groups, and what `#5041` includes (S)
- [x] Work offsets as macros (S–M): reading and writing `#5221`… and `#5201`…
- [x] Ctrl+click a call to open its subprogram (S)
- [ ] Check in a FANUC manual the lathe order of `#5221`…, and when a new offset takes
  effect (S)
- [x] Show calls in the N map (S)
- [x] Subprogram folder per machine (S): searched after the file and its folder, for
  stand-ins for macros in the control
- [x] `G31` skip move (S): a feed move for its own block, drawn to its end
- [x] Where the probe touches (S): `(TOUCH [@-3.2])` or `(TOUCH {-3.2})` in the `G31`
  block stops the move and sets `#5061`…
- [ ] Starter stand-ins for probing cycles (S), once the probe's manual is here
- [ ] Check `#5061`… on the machine (S), once the probes are here
- [ ] Check in a FANUC manual whether `F` in a `G31` block is kept (S)

## 6. Canned cycles

Each version of a cycle has its own entry, stating its control, manual, section
and confidence, and is tested against an example from that source. Unchecked
cycles are marked as less certain.

- [ ] Source and check the 13 existing mill cycles (M)
- [ ] FANUC lathe `G70`–`G76` (L), then Haas variants
- [ ] Lathe drilling, `G80`–`G89` (M)

Before each group, write a short checklist of questions to look up in the
machine's manual.

## 7. Vision

- [x] Two-way linking (M): click a move to jump to its line, or put the caret on
  a line to highlight its moves. For looped lines, show every pass faintly and
  the selected occurrence brightly.
- [x] Section filter (M): **Isolate** for the lines selected in the editor, or
  the caret's N block. Works in Source and Trace modes. (N blocks nested under each
  tool were tried; the list doesn't scale.)
- [ ] Real-time playback using Chronoblade times, with speed control (M). Moves
  with unknown time need a fallback.

## 8. Circle/helix helper

Describe the shape and KAIJU writes the code. Fields accept numbers or macros.
Depends on stage 4 for choosing free macros.

- [ ] Circle, arc, helix and spiral, with CW/CCW and a preview (M)
- [ ] Solver: enter any valid combination and it fills in the rest (M)
- [ ] Previous and next lines, tangent at either end, straight entry and exit (M)
- [ ] Circle-milling feed compensation for the tool-centre path (S)

Helixes are always written as `WHILE` loops, so they can be edited again later:

```gcode
(KAIJU HELIX CCW)
#100=0. (CENTRE X)
#101=0. (CENTRE Y)
#102=20. (PATH RADIUS)
#103=3. (DEPTH PER TURN)
#104=-10. (FINAL Z)
#105=0. (CURRENT Z)
G0 X[#100+#102] Y#101
G1 Z#105 F200.
WHILE[#105GT#104]DO1
#105=#105-#103
IF[#105LT#104]THEN #105=#104
G3 X[#100+#102] Y#101 Z#105 I-#102 J0 F300.
END1
(KAIJU END)
```

- The helper finds the markers and reads the values back from the code. If the
  loop no longer matches the template, it leaves it alone and says so.
- Reject a depth per turn of zero or less, which would never end.
- Offer a flat finishing pass.
- Use macro and `DO` numbers the program isn't already using.
- Plain circles and arcs are ordinary `G2`/`G3` blocks.

The example is a design sketch, not yet checked on a machine.

## 9. C axis and mill-turn

One lathe profile changes mode as the program runs; there is no separate
mill-turn mode.

- [ ] `G7.1` cylinder mode and cylinder view (L)
- [ ] Live-tool spindle tracking (M)
- [ ] Show the current mode in Sense and Vision: turning, C-axis, polar or
  cylinder (S)

## 10. Warpaint strip-down

- [ ] Remove sections, the editor panel and the command (M). Keep the core
  decoration code as a central point, including the tool stripes shared with Sense.
- Note the loss of saved sections in the changelog.
- The Vision section filter doesn't use the N-range parsing; it reads
  `MetaProgramSections`.

## 11. Japanese translation

- [ ] Commands and settings (M)
- [ ] Menus, reports, hovers and alerts (L)
- [ ] Codex (L), once features settle

Make text translatable as features are touched. Machining terms need review by
a Japanese-speaking machinist.

## Later

These need someone who can test them:

- Lathes with a Y axis: motion, planes, drawing and timing
- Mazak and other non-FANUC controls
- B-axis positioning

Deferred:

- [ ] Convert `macrohunter_demo.gif` and `vision_demo.gif` to animated WebP (S)

## Not planned

- **LinuxCNC subroutines:** removed from scope in 0.7.1
- **Six-axis machining:** too large for the benefit
- **Separate mill-turn mode:** see stage 9

## Still to find out

- Sense: which reading seemed wrong
- A sample program with `G65` calls
- Whether an available lathe has `G7.1`
