# KAIJU Coil

**Sources:** `src/kaijuCoil/`

## Responsibility

Coil (`kaijuNC.coil`) is a sidebar view that draws a circle, arc, helix or
spiral at the caret, takes its values, and writes the code. It has its own
activity-bar icon because VS Code opens a new Explorer section too small to use.
The view and its icon show only while a G-code editor is visible: `index.js`
keeps the `kaijuNC.coil.available` context key that the view's `when` reads.

| File | Owns |
| --- | --- |
| `index.js` | The view, its command, following the caret, and the one edit Insert or Replace makes |
| `reader.js` | What is at a line: an arc with the lines around it, a KAIJU block, or room for a new shape |
| `sources.js` | The program's own macros behind the tool's position and feed |
| `session.js` | What each change does, and the lines that would be written |
| `arc.js` | The arc solver: five values (three without a line out) give the shape |
| `place.js` | What is in the way at a place, and what the lines after it would do differently |
| `terms.js`, `formulas.js` | Macro expressions, and which worked-out words follow the macros |
| `code.js` | The G-code of each shape |
| `block.js` | A block's opening comment, and whether its lines still match it |
| `lines.js` | Writing some words of a line again and leaving the rest |
| `view.js` | The page's data: fields, notes, code, drawing |
| `client.js`, `page.js` | The page |

## Rules

- **The caret is the input.** On an arc, Coil edits that arc and the straight line
  after it, unless that line switches between `G90` and `G91` or has X or Z after an arc in U
  and W. In a KAIJU block it edits the block. Anywhere else it shows a new
  shape, which replaces a blank line or goes after the caret's line.
- **A changed arc or block stays** with its line when the caret leaves, until it is
  written or reset. It starts again when its start, its modes or a line it writes over
  changes. A new circle, helix or spiral comes along with the caret instead, and is where
  the tool is unless its centre was typed. In a program in the other units it waits for the
  caret to come back, so millimetres never become inches.
- **What you type is what is written.** A field takes a number, a macro or an
  expression. Coil never adds a macro, and a loop uses the one typed in **Loop**;
  without one the turns are plain lines.
- **Macros are followed or it says so.** A worked-out word is a formula only if it
  gives the solver's answer for other macro values too; otherwise it is today's
  number and a note names it. This includes macros that set where the arc starts
  (`sources.js`). In a loop a helix counts its turns from the macros, but the passes of a
  spiral are today's number. Where a line runs again from a place these don't explain, a note
  offers Inc.
- **An arc that doesn't fit** shows the engine's message until it is changed, and the line
  after it keeps the end it was programmed with.
- **A full circle stays as it is.** It has no other end to solve for, so only a new shape
  can be made on its line.
- **The drawing is the code.** Moves, times, warnings and the preview come from running
  the written lines through the shared trace and motion engine. The path's
  shape is never worked out a second time for the page.
- **A KAIJU block** starts with a comment holding its values, such as
  `(KAIJU HELIX CCW X0. Y0. D30. T12. TOP0. BOTTOM-10. PITCH2. F500.)`, and ends with
  `(KAIJU END)`. Lines that no longer match it are left alone until **Write it again**;
  N numbers, spacing, `G03` for `G3` and `;` don't count as changes.
- **Absolute or incremental** is the program's own until switched: `G91` on a mill, `U`
  and `W` on a lathe.
- **The lines after keep their meaning.** A block puts back the plane, the mode, G0 or
  G1, and the feed. A new arc puts back G0 or G1 when the lines after it need it. The preview
  runs up to 30 lines after the written ones, up to the next branch, as they are
  and as they would be. A different G code stops the writing; an arc that no longer fits,
  a shifted incremental program, another depth or another feed is a note.
- **Nothing is written** (an error note, with Insert or Replace off) inside a canned
  cycle, after the end of the program, as a circle, helix or spiral under G41 or G42,
  as a new shape under inverse time feed, or with a value that makes no sense. Polar
  and cylindrical interpolation, polar coordinates and absolute arc centres make the
  page unavailable. Rapids sideways at depth and turned coordinates are notes.
- **Feeds are written as typed**, to six decimals. One worked out for the wall has tenths, or
  three digits when it is small, so feed per revolution and inch feeds keep their size.
- **Lines end in `;`** where the machine requires it or the lines around do it.

## Connections

- `MetaMotionEngine`: `getProgramStateAtLine`, `estimateMotionAtLine` for one move,
  `analyzeVisionRange` for the preview, and `parseWords`. Samples run without work
  offsets, so positions stay as programmed. The position at the line is in the active work
  frame, also after a G53, G28 or change of work offset. An axis whose place in that frame
  isn't known counts as unknown.
- `MetaExecutionTrace`: `buildExecutionTrace` for the preview, `readProgramFlow` for a
  free `DO` number, and the passive trace.
- Sense's chosen occurrence (`kaijuSense/occurrence.js`), so a looped line shows
  the same pass in both.
- `MetaGCodeDialect` for the machine's own codes, `MetaMacroEngine` for
  expressions, `MetaMacroInspection` for where a Loop macro is used, and
  `MetaMachineMode` for usable macros, lathe settings and the semicolon mode.
- The Reconstructor's formatter (`getFormattingOptions`, `addSemicolonToLine`) for `;`.

## Boundary

Coil reads positions, modes and macro values from Meta, and never works out
motion or control flow from source. Its own maths is the geometry of a shape
that isn't in the program yet.
