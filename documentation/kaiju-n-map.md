# KAIJU N Map

**Sources:** `src/kaijuNMap/` (`index.js`, `model.js`, `page.js`)

## Responsibility

N Map (`kaijuNC.nMap`) shows a program's N blocks and the jumps between them in
a tab beside the editor. `index.js` owns the command, the panel and navigation;
`model.js` turns shared results into blocks, rows and arrows; `page.js` lays
them out.

- **Blocks** are `MetaProgramSections` sections (N blocks and subprograms' O numbers), plus *Start* for code before
  the first one. A block's run count is how often its N line ran, also for calls from
  another file (`callsFromFiles`).
- **Rows** are its `GOTO`s, `WHILE`s and subprogram or macro calls (no arrow to another file or
  for the way back), plus an `END` or skipped `IF` branch that
  crosses blocks. A `WHILE`, or a `DO` without one, counts passes. Other ordinary flow inside a block has
  no row.
- **Arrows** go from a row to a block; the grey arrow is flow straight on into
  the next block, and is drawn only if it ran.
- **Per entry.** A block in a nested loop says in its count's tooltip how often
  it runs each time it's entered from outside its own loop.
- **Runs cut short** (`capped`, `repeating`, `error`): counts in the loop it
  stopped in end in `+`, and other blocks are *not reached*, not *never ran*. A
  `#3000` alarm is the program's own end, so it isn't cut short. When Trace
  identifies the loop it stopped in (`trace.stop.loop`), N Map highlights that
  loop's blocks, jump rows, jump arrows, and fallthrough arrows in error red
  and adds a **Stopped loop** summary with clickable block and line links.

## Connections

- Consumes the passive trace (`getExecutionTrace`: `executionPath` through
  `getLineOccurrence`, `jumps`, `calls`, `returns`, `stop`, `stopLine`, `stoppedOnArrival`, `stopCallLines`, `problems`, `assumptions`),
  `MetaProgramSections`, and `TOOL_COLORS`.
- Follows `onDidChangeExecutionTrace`; until Trace finishes, the last map stays
  up, or the program is shown as written without counts. A finished run is sent
  once (`shownTrace`): pressing a block gives the panel the focus, and a redraw
  then would take the block away before the click is over.
- `MetaReportSource` binds the panel to the program it was opened on. Clicks
  carry the map's document version and are ignored after an edit.

## Boundary

N Map never executes or parses control flow. A jump it should show, or a count
it needs, belongs in `MetaExecutionTrace`. A literal `GOTO` whose target is
missing is marked in red, and stops Trace if it is taken.
