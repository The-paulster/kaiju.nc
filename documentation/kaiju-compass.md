# KAIJU Compass

**Sources:** `src/kaijuCompass/`

## Responsibility

Compass (`kaijuNC.compass`) is a sidebar view that draws a circle, arc, helix or
spiral at the caret, takes its values, and writes the code. It has its own
activity-bar icon because VS Code opens a new Explorer section too small to use.

| File | Owns |
| --- | --- |
| `index.js` | The view, its command, following the caret, and the one edit Insert or Replace makes |
| `reader.js` | What is at a line: an arc with the lines around it, a KAIJU block, or room for a new shape |
| `sources.js` | The program's own macros behind the tool's position and feed |
| `session.js` | What each change does, and the lines that would be written |
| `arc.js` | The arc solver: five values (three without a line out) give the shape |
| `terms.js`, `formulas.js` | Macro expressions, and which worked-out words follow the macros |
| `code.js` | The G-code of each shape |
| `block.js` | A block's opening comment, and whether its lines still match it |
| `lines.js` | Writing some words of a line again and leaving the rest |
| `view.js` | The page's data: fields, notes, code, drawing |
| `client.js`, `page.js` | The page |

## Rules

- **The caret is the input.** On an arc, Compass edits that arc and the straight line
  after it. In a KAIJU block it edits the block. Anywhere else it shows a new
  shape, which replaces a blank line or goes after the caret's line.
- **A changed arc or block stays** with its line when the caret leaves, until it is
  written or reset. A new circle, helix or spiral comes along with the caret instead.
- **What you type is what is written.** A field takes a number, a macro or an
  expression. Compass never adds a macro, and a loop uses the one typed in **Loop**;
  without one the turns are plain lines.
- **Macros are followed or it says so.** A worked-out word is a formula only if it
  gives the solver's answer for other macro values too; otherwise it is today's
  number and a note names it. This includes macros that set where the arc starts
  (`sources.js`). Where a line runs again from a place these don't explain, a note
  offers Inc.
- **The drawing is the code.** Moves, times, warnings and the preview come from running
  the written lines through the shared trace and motion engine. The path's
  shape is never worked out a second time for the page.
- **A KAIJU block** starts with a comment holding its values, such as
  `(KAIJU HELIX CCW X0. Y0. D30. T12. TOP0. BOTTOM-10. PITCH2. F500.)`, and ends with
  `(KAIJU END)`. Lines that no longer match it are left alone until **Write it again**;
  N numbers, spacing, `G03` for `G3` and `;` don't count as changes.
- **Absolute or incremental** is the program's own until switched: `G91` on a mill, `U`
  and `W` on a lathe. A block puts back the plane and mode it changes.
- **Not written:** polar or cylindrical interpolation, absolute arc centres, and new
  shapes under inverse time feed.

## Connections

- `MetaMotionEngine`: `getProgramStateAtLine`, `estimateMotionAtLine` for one move,
  `analyzeVisionRange` for the preview, and `parseWords`. Samples run without work
  offsets, so positions stay as programmed.
- `MetaExecutionTrace`: `buildExecutionTrace` for the preview, `readProgramFlow` for a
  free `DO` number, and the passive trace.
- Sense's chosen occurrence (`kaijuSense/occurrence.js`), so a looped line shows
  the same pass in both.
- `MetaGCodeDialect` for the machine's own codes, `MetaMacroEngine` for
  expressions, `MetaMacroInspection` for where a Loop macro is used, and
  `MetaMachineMode` for usable macros and lathe settings.

## Boundary

Compass reads positions, modes and macro values from Meta, and never works out
motion or control flow from source. Its own maths is the geometry of a shape
that isn't in the program yet.
