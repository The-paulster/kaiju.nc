# KAIJU Trace

**Sources:** `src/kaijuTrace/` and shared `src/MetaExecutionTrace.js`

## Responsibility

KAIJU Trace runs a debounced, bounded execution pass after a G-code document
settles. It presents trace health in the right-side status bar. Its tooltip
lists every assumed-zero macro and every safety or flow problem; a run that finished
with problems reads **KAIJU Trace: ready, 2 problems**. When the run
ends before the program does, the tooltip opens with the line it stopped on,
why (a `#3000` alarm with its message, a division by zero, a flow error, the
step cap or a repeated state), and how it got there as a path of line numbers:
`→` is a jump, `↓` is running on with no jump and `✕` marks the stop, so
`Path: L1 ↓ L91 → L107 ↓ L121 ✕` ran from the start to line 91, jumped to 107
and fell through to 121. The path shows at most five line numbers; it starts
with `…` when earlier jumps are left out.
A run caught in a loop (a repeated state, or the step cap after a jump back up)
shows the loop instead, from its top through its jumps back to the top again:
`Loop: L2 ↓ L5 → L2 ↻`. For a repeating state that spans multiple jumps or
encloses an inner loop, the engine reconstructs the outer cycle so the
offending back-jump is shown rather than the last inner jumps. A `#3000` or
division-by-zero stop reads **KAIJU Trace: alarm**. The engine records this as
`trace.stop`; the status bar only presents it.
`kaijuNC.trace.maxExecutionSteps` is the one configured execution-step cap for
passive Trace and explicit traces used by Decomposition, Vision, Chronoblade,
and Macro Hunter. The default is 1,000,000 steps (maximum 10,000,000). A
repeated execution state can still stop a trace earlier, and so can a `WHILE`
loop that provably never ends: its condition's macro inputs are unchanged since
the previous pass, nothing in its body sets one, and its body has no `GOTO`, call,
alarm or program end. A condition that reads a system variable, or a modal call in
effect, is no such proof. A loop that waits for the clock (`#3001`, `#3002`), as a `WHILE` or an
`IF ... GOTO` back, runs once and the run goes on (`readClockWait`), with a `clockWait` problem and
`clockWait` on the entry, which Chronoblade turns into a row with unknown time. Each line's
masked text and control syntax is parsed once per trace, and endless-loop state
keys are recorded only where execution arrives by a jump, so large CAM programs
trace in a fraction of a second per 100,000 lines. A state key is a digest of the
macro values, open calls, loops and branches, so a long loop's memory doesn't grow
with the number of macros.

## Connections

- `MetaExecutionTrace` owns reusable execution state, loop/GOTO traversal and
  nested `IF [...] THEN` / `ELSE` / `ENDIF` branch selection,
  macro history, initial macro state, per-occurrence trace lines and macro
  deltas for explicit inspection, the execution-to-formatted-line mapping, and
  the cache. Its passive file-open run
  keeps only the health and macro-history data needed by Trace and Sense;
  Vision and Chronoblade explicitly request the fuller per-occurrence data when opened.
- A `DO` without `WHILE` is a loop whose condition is always true. One with no way out
  stops as repeating on its second pass.
- `addTraceObserver` lets Alert's motion checks follow the passive run's
  executed lines without a second trace. A failing observer is dropped for that run.
- On machines where `;` starts a comment (`semicolonMode`), the text after it is
  masked before labels, control flow, assignments and program ends are read.
- A passive run is kept while the document version, trace settings, block
  delete, `semicolonMode`, `emptyMacros`, the motion options and every observer's `getSignature` are unchanged, so switching tabs or
  saving doesn't retrace. An edit that leaves the masked code (ignoring trailing
  blanks), macro aliases and header defaults unchanged also reuses the result, except
  after an alarm, whose message is a comment. A changed setting retraces the programs on
  screen; N Map asks for its own program's trace.
- One finder looks a called program up once per run, found or not. The O numbers of a
  folder's files are kept until the folder's time changes or the file is saved in VS Code
  (`forgetProgramNumbers`); saving into a file elsewhere isn't noticed.
- A run is made again when a file it called is edited, also behind that file's tab
  (`usesProgramFile`), or was edited before the run ended.
- Passive runs advance in slices of about 12 ms and are abandoned when the
  document changes. Observers must expect a run that never reaches `finish`.
- `getDetailedExecutionTrace` gives Vision, Chronoblade, Decomposition and Macro
  Hunter one shared detailed trace per document version and inputs. Only the
  latest is kept; treat it as read-only. `buildExecutionTrace` stays synchronous.
- Decomposition consumes the same occurrence stream and formats its optional
  condition/assignment metadata; it is not a second execution engine.
- The passive run records a compact `executionPath` (line and selected branch per
  step) that Sense's motion hovers and cursor status follow.
- Sense consumes per-line macro histories, showing all values through ten
  occurrences and otherwise the first five and last five, with the value before
  those last five kept for comparison.
- Decomposition remains interactive and requests unresolved macro values when
  explicitly run, then rebuilds this same shared execution stream with them.

## Boundary

Trace status presents shared results; it does not implement macro parsing or
control flow. The passive trace never prompts for values: unresolved macros are
assumed to be zero and reported visibly, while execution caps and repeated
states prevent an unresolved loop from running indefinitely.

Trace evaluates computed targets such as `GOTO #198`, `GOTO [#198 + 1]`, and
`IF [#199 GT 0] GOTO #198` with the current macro values each time the branch
is taken. The target must resolve to a non-negative safe integer and a matching
`N` label. Trace records the destination for Decomposition and passes only the
resulting execution order to motion consumers. A taken `GOTO`, literal or
computed, whose target is invalid or missing stops the trace at the branch line
with a problem of kind `blockedGoto`, which Alert reports.

Subprogram calls run as part of the same pass. `MetaSubprograms` reads the call
and finds the program: in the file of the call (from its O number to the next), in the
document, in a file of the same folder, or in the machine's `subprogramFolder`. A called
file's own header names its macros; a name it doesn't have is the document's. `MetaExecutionTrace` runs it, with a call stack that
keeps each caller's open loops and branches apart and is part of the repeated
state key. Another file's lines follow the document's own in the pass; results
give them the calling line and `external`, so no consumer sees a line the
document doesn't have. A call that can't be followed (missing program or N
label, a number that isn't whole, more than 10 deep, no `M99`) stops the trace with
a problem of kind `blockedCall`. `M99` in the main program ends the run; the
main program ends at the next O number. A passive or detailed result is kept
only while the files it looked up are unchanged. The machine's call codes,
`subprogramNumbers`, `m97LocalCall` and `subprogramFolder` are part of the run signature.

A macro call (G65) works the same way with local macros of its own: the frame keeps
the caller's #1-#33 (part of the state key), and the change is applied after the
calling block is recorded, so that block shows the caller's values. The path keeps
it by step (`localChanges`) and observers get it with the next line. One whose
program isn't found is skipped: a `skippedCall` problem, and the block keeps its
text. Only EQ and NE tell an empty macro from zero; one assumed zero
(`assumedMacros`) matches both.

Modal macro calls (G66, G66.1, G67) are a stack, `modalCalls`, also part of the state
key. `MetaMotionEngine.isMoveBlock` says whether a block moves; the newest G66 then
runs like a macro call from that block, with only the older ones in effect inside it.
Its locals are kept between calls, so a modal "enter" or "leave" names the call
(`modal`) and the G66 block gives observers a `modal` change with the arguments.
`calls` counts it on the G66's line. The path's text keeps the G66 and G67, so the
Sense bar knows the call is on.

A canned cycle's macro runs in the same pass, as a program of its own (`MetaCycleMacro`): `localMacros` are the
local macros it starts with, all others empty, `motionOptions` replaces the document's, and `visitLine`
also gets the macro values at each line.

System variables (#4001-#4999, #5001-#5199, and the work offsets #5201-#5328) are set before each line that reads one, by
`MetaMotionEngine.createSystemMacroReader`, which follows every executed block's modal
state and position. It runs only when the program names one, or calls a program in another
file, because it makes a trace about three times slower. One it can't give is empty and
listed in `assumptions` and `assumedEmpty`. The path keeps the values by step
(`systemMacros`), with the macros assumed zero at the step that first read them. The machine's motion options are part of the run signature.

Structured conditional syntax is interpreted whenever it appears in a program;
it is not enabled or disabled by the active machine profile. Trace pairs nested
blocks, executes only the selected branch, and exposes that branch's effective
NC text to motion consumers. An inline `IF [...] THEN action ELSE action` also
contributes only its selected action, which can be a `GOTO`. Unmatched `ELSE` or `ENDIF`, duplicate
`ELSE`, and missing `ENDIF` markers are reported through the shared flow checks.

Shared conditional matching and execution recognize a leading optional-block
prefix `/` or `/1` through `/9`, including sequence-numbered IF/ELSE/ENDIF
blocks. Source positions remain unchanged. The block delete
switch (`kaijuNC.machineProfiles.blockDelete`, default off) decides whether they
run. When on, the text from the slash to the block's end is masked before
labels, conditionals, and loops are read; an `N` label before the slash remains
a GOTO target. Wholly deleted blocks produce no execution entry, and the status
bar adds **· block delete**. One switch covers `/` and `/1`-`/9`. Comments,
angle-bracket text, and division operators do not act as block prefixes.

An explicit playback consumer may request initial macro state, recorded
per-occurrence macro deltas, and source-defined decimal precision for macro
assignments. Ordinary passive Trace runs do not create that extra snapshot
data. Playback restores and reuses the prepared data; it does not evaluate
source text while navigating.

To supply a passive default, place an initial header comment before the first
executable G/M block, for example `(#100 [@3.000])` or
`(#100 = Diameter [mm][@150.000])`. A trailing `{number}` or `[@number]`
provides Trace's initial value using the same rules; a name is optional. Both accept signed decimal
literals, or one numeric macro such as `(#160 stored thickness [@#100])`, which
copies that macro's own header default (in any order, through chains). A
reference to a macro with no header default, or a loop, gives no default.
Expressions are not accepted; ordinary unit brackets such as `[mm]` are unchanged.
