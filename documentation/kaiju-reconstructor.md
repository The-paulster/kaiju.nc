# KAIJU Reconstructor

**Sources:** `src/kaijuReconstructor/`

## Responsibility

Reconstructor owns deterministic document formatting. `formatter.js` contains
the formatting rules and VS Code formatting provider; `command.js` owns the
command-palette flow; `options.js` exposes formatting options.
`commentToggle.js` owns what **KAIJU Toggle Comment** (Ctrl+/) makes of the selected
lines. Each line gets its own `(/ ...)`, because a comment ends at the first `)` and on its
own line; its own comments move behind it. Only lines with that mark are restored, so
notes, and code that was already commented out, stay comments.
H is included in the default decimal-address list for incremental C moves on a lathe.
On a mill every H outside a macro call names an offset and is left as written. On a lathe, an H after an explicit same-block `G43`/`G43.1`/`G43.2`/`G43.4`/`G43.5`/`G44` tool-length command retains its
written offset value, including bracketed expressions. So does the H of a subprogram call
(`M98 H21`), which is an N number; `MetaSubprograms` says which blocks are calls. The
formatter tracks no modal context across lines but the active drilling cycle (below).

`MetaMotionEngine.getWholeNumberWordRanges` says which words of a cycle block are counts,
angles or least-increment values, from the machine's bindings. Alert skips the same words
in its missing-decimal check. Both read the lines in order through `createActiveCycleReader`,
so `X20. K2` is a repeat count under a drilling cycle an earlier line left on.

The bracketed text of `DPRNT` and `BPRNT` is left as written. Nested comment parentheses
become brackets only when every `(` in the line is closed.

Semicolon insertion puts `;` after the last code character outside comments,
so a comment between two words does not split the block. On machines where `;`
starts a comment (`semicolonMode: "comment"`), Reconstructor treats `;` tails
as protected comments and skips end-of-block semicolon insertion.

## Connections

- Decomposition reuses the formatter for its trace output.
- Coil uses `addSemicolonToLine` for the lines it writes.
- The Extension Host registers the provider and command.
- Reads the active machine's `requiresSemicolons` through `MetaMachineMode`
  when building formatting defaults. Legacy `kaijuNC.format.autoSemicolon`
  remains the fallback without an applied machine profile; explicit formatting
  command choices take precedence. Semicolon insertion remains in the formatter.

## Boundary

The active machine's `requiresPercentDelimiters` (default false) supplies
`addPercentDelimiters` for both the Reconstructor command and Format Document.
When enabled, nonempty output has standalone `%` lines at its outer boundaries.
Existing boundary delimiters are reused, internal `%` lines are preserved, and
boundary `% ;` spellings are restored to `%`. Outer blank lines are removed;
the source newline style and presence of a final newline are retained.
Semicolon insertion always leaves standalone `%` lines unchanged.
`makeFormatEdits` gives added `%` lines as edits of their own and replaces the program line
for line, so a report on selected lines and a pinned line stay on their code.
Decomposition explicitly disables delimiter insertion to preserve occurrence
line mapping in its generated inspection trace.

Do not hide formatting rules in the command or options files. Reconstructor
rewrites presentation of source text; it does not own semantic diagnostics,
motion interpretation, macro evaluation, or language grammar highlighting.
