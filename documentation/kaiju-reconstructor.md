# KAIJU Reconstructor

**Sources:** `src/kaijuReconstructor/`

## Responsibility

Reconstructor owns deterministic document formatting. `formatter.js` contains
the formatting rules and VS Code formatting provider; `command.js` owns the
command-palette flow; `options.js` exposes formatting options.
H is included in the default decimal-address list for incremental C moves.
An H after an explicit same-block `G43`/`G43.1`/`G43.2`/`G43.4`/`G43.5`/`G44` tool-length command retains its
written offset value, including bracketed expressions. The formatter does not
track modal context across lines.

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
Decomposition explicitly disables delimiter insertion to preserve occurrence
line mapping in its generated inspection trace.

Do not hide formatting rules in the command or options files. Reconstructor
rewrites presentation of source text; it does not own semantic diagnostics,
motion interpretation, macro evaluation, or language grammar highlighting.
