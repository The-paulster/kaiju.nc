# Shared Data Access Contracts

Use this page before adding a parser, evaluator, simulator, or machine-state
lookup. Feature modules own presentation; these Meta APIs own shared facts.

## Source text and macros

For static macro relationships, use `inspectOrphanMacros(document, options)`
from `MetaMacroInspection`. It returns `{ undefinedUses, unusedDefinitions }`;
each item contains `macro`, `name`, deduplicated one-based `lines`, and exact
zero-based `{ line, start, end }` occurrences with exclusive end. Pass the
owner-provided Orphan Killer options to share configured ignored ranges, and
`semicolonComments` when `;` starts a comment on the machine.
Macros declared by `MetaMacroEngine.buildAliasEntries` are excluded from
`undefinedUses` when Alias supplies a name for them.
This is source inspection, not proof of runtime assignment or call semantics.

| Need | Import | Contract |
| --- | --- | --- |
| Find macros outside a machine's list | `inspectUnlistedMacros` from `MetaMacroInspection` | Takes `{ ranges, semicolonComments }` and returns the same items, for macros the program names. |
| Read a macro list | `parseMacroRanges`, `isMacroInRanges`, `formatMacroRanges` from `MetaMacroEngine` | `"1-33, 1001-"` as `[{ start, end }]`, `end` being `Infinity` when open. Unreadable parts are skipped, or throw with `strict`. `isMacroInRanges` is `undefined` for a macro name without a number. |
| Ignore comments and angle-bracket text | `maskProtectedRanges` from `MetaTextRanges` | Returns text of identical length with protected characters replaced by spaces. Source offsets remain valid. |
| Inspect protected spans | `getCommentRanges`, `getAngleBracketRanges`, `isInsideRange` from `MetaTextRanges` | Inclusive `{ start, end }` offsets into the original line. |
| Find assignments | `findMacroAssignments` from `MetaMacroEngine` | Returns normalized macro name plus the unevaluated value expression. |
| Resolve aliases or expressions | `buildMacroAliasMap`, `evaluateNumericExpression`, `resolveMacroAlias`, `setMacroValue` from `MetaMacroEngine` | One numeric/alias interpretation for every consumer. |
| Read header defaults | `buildInitialMacroDefaults` from `MetaMacroEngine` | Returns the shared trailing-`{number}` or `[@number]` defaults as a `Map`, with identical header and numeric-literal rules; a marker naming one macro (`[@#100]`) copies that macro's header default. |
| Read a macro or address-value token | `readMacroToken`, `readNumericValueToken` from `MetaMacroEngine` | Returns `{ text, start, end }` with exclusive end, or `undefined`; balances nested brackets and recognizes `#[expression]`. A value's sign may have spaces after it (`Z - #1`). |
| Resolve an assignment target | `resolveMacroReference` from `MetaMacroEngine` | Returns the numeric/alias target in the supplied macro state, or `undefined` for an invalid indirect address. |
| Collect evaluated macro references | `getExpressionMacroReferences` from `MetaMacroEngine` | Returns unique direct references and resolved indirect variables, including address inputs, using the supplied values and aliases. |

`evaluateNumericExpression` accepts indirect reads and nested address expressions.
An optional fourth argument, `onMacroRead(macro)`, runs before each value lookup,
including address inputs and dereferenced variables. Trace uses it for its
reported assumed-zero inputs. `setMacroValue` accepts an indirect target and
updates the selected variable; an invalid target performs no write. Trace
assignment metadata preserves the source spelling in `macro` and records the
actual target in `resolvedMacro`, before an assignment can change its own pointer.

Do not copy assignment regular expressions, protected-text masking loops, or a
smaller expression evaluator into a feature or another Meta model.

## Machine and controller meaning

Call `getMachineModeForDocument(document)` from `MetaMachineMode`. Its result is
the complete per-program interpretation context:

| Field | Meaning |
| --- | --- |
| `profileError` | Undefined for a usable selection; otherwise the reason analysis is unavailable. Consumers must not present substitute-machine results. Included in `motionOptions`. |
| `workOffsetsSource` | `program` for saved per-file offsets or `machine` for inherited defaults. |
| `profile` | Mill/lathe profile and default feed behavior; only authoritative when `profileError` is absent. |
| `machineProfile` | Selected named machine definition, including its G-code profile and behavior settings. |
| `machineSettings` | Active named machine settings, or undefined while preserving legacy settings/mode records. Pass C-axis coordinate/reset behavior; use rapid/tool and `customTimes` timing defaults in reports, `requiresSemicolons` as the semicolon formatter default, and `requiresPercentDelimiters` as the default for outer program delimiters. |
| `motionOptions` | Shared derived machine options: axis rapid rates, turret indexing, C travel/feed rules, physical spindle maximum, CSS units, startup defaults, effective work offsets and the machine's shared X/Y/Z work reference shift. Spread after legacy fallbacks; legacy mode records still receive shared program offsets. |
| `xAxisMode` | Radius or diameter interpretation used by motion geometry. |
| `gCodeDialect` / `gCodeDialectId` | Selected controller keybinding table. |
| `machineModeSource` | `document` for a saved selection, `inferred` for confident automatic detection, or `fallback` for the configured/ambiguous fallback. |

For work-offset editing, call `getDocumentWorkOffsets` and
`saveDocumentWorkOffsets(document, offsets)` from `MetaMachineMode`. Undefined
means inherit the selected machine; saving undefined removes the program
override. `onDidChangeWorkOffsets` refreshes consumers without changing machine
identity. Reads preserve existing saved Vision offsets.

Pass the derived feature options into Motion Engine calls. Do not read another
feature's setting directly to infer machine state.

Controller words are inputs, not stable meanings. Use canonical operations and
the active profile through `MetaGCodeDialect`. `resolveGCodeOperations(words,
options)` interprets authored G/M words; `getGCodeWordForOperation(operation,
options)` supplies the profile spelling for presentation, including M words.
A missing binding is
`undefined`/`null`, not permission to fall back to an ISO word.

Machine Mode owns custom-profile Settings and its editor. Its only Meta-facing
write path is `normalizeCustomGCodeDialectProfiles()` followed by
`setCustomGCodeDialectProfiles()`. All other features keep reading the
selected profile through `getMachineModeForDocument(document)`; they never
read profile JSON or Settings directly.

Work coordinate operations `coordinate.work1` through `coordinate.work6` select
stable G54-G59 work-offset slots. Report `coordinateSystem` values for work frames
identify those slots, even when a profile changes the authored selector word.
Dialect operation definitions carry the target `coordinateSystem`; consumers
must not derive frame identity by subtracting a number from the authored G word.

A machine's `nonMotionCodes` (in `motionOptions`) reach every walker through
`MetaMachineCommands`. A listed G-code takes its whole block: no word on it sets
position, tool, speed, feed or modal state. A listed M-code changes nothing.
`analyzeVisionRange` returns one event row per executed command, in order, before
any move on the same line: `markerKind: "machineCommand"`, the unchanged
`position`, `executionIndex` (with a trace), one-based `lineNumber`, and
`machineCommand: { code, name?, words: [{ letter, value, raw }] }`, where `name`
is the machine's name for the code (`nonMotionCodeLabels`); a named row's
`instruction` reads `M80 (Open door) not simulated`. Values are evaluated
at that occurrence; `value` is null when unresolved, or when the word reads a
macro Trace assumed to be zero. A macro calculated from an assumed one keeps its
calculated value. The block's other words (without N) belong to its first listed
G-code, or without one to each listed M-code.
In the status read model (`getModalStateAtLine`), a listed code with a group sets
that group's entry: `{ key: "command:<group>", command, group, code, label, shortLabel }`,
ordered after the dialect's groups in the order the groups were first used. A group
has no entry until one of its codes runs, and none is ever turned off.
`motionOptions.positionAfterCode` can change the position after one listed G-code.
That makes no row: the event keeps the position before it, and the next move
starts from the new one.

`analyzeVisionRange` returns programmed work-offset writes as non-motion event
rows with `markerKind: "workOffset"`. Follow `warnings` for skipped writes.
Geometry and timing already include successfully applied writes in execution
order. The configured offsets are the starting values for the pass.

## Motion and modal data

Use `MetaMotionEngine` for all motion/modal interpretation:

| Consumer need | API |
| --- | --- |
| Cursor hover | `estimateMotionAtLine` (optional `execution`, below) and `getMotionCodeForGCode` |
| Cursor modal status | `getModalStateAtLine` (cached walk; report edits with `noteDocumentEdit`; optional `execution`, below) |
| State at a line, for code to be written there | `getProgramStateAtLine(document, lineNumber, options, execution, { after })` (same walk): `position` in the active work frame (an axis not known there is undefined), modes, feed and speed, units, polar and cylindrical interpolation, `cutterCompensation`, `cannedCycle` and `activeTransforms` (the active words, where there are any), `macroValues` and `macroAliases`, before the line or after it; or `{ profileError }` |
| Macro value after a line's occurrence | `getMacroValueAtLine` (same walk and `execution` as `getModalStateAtLine`; `NaN` without a value). Prefer `MetaExecutionTrace.getMacroHistory` for the occurrences it records. |
| Arc and feed diagnostics | `analyzeArcAtLine`, or `createMotionCheck(document, options, { arcs, feed, corners, toolChanges, safety, stoppedFeed })`, which returns `{ visitLine(lineNumber, effectiveCodeLine), finish() }`. Feed it executed lines through `MetaExecutionTrace.addTraceObserver(factory, { getSignature })` (the passive trace) or `buildExecutionTrace`'s `visitLine`; `finish()` returns `{ arcs, missingFeeds, corners, lowToolChanges, safetyFindings }`: arc analyses by line, feed findings as `{ lineNumber, zeroFeed, word, inverseTime?, inverseTimeWord? }` (`inverseTime` is `during` or `after` when inverse time dropped the feed), tool changes outside the configured Z bounds as `{ lineNumber, z, word, above? }`, machine safety findings, and `stoppedFeed` ones for a feed per revolution on a stopped spindle, by `kind` and `lineNumber` with the relevant values and source range, and `,R`/`,C` corners that aren't applied as `{ lineNumber, message, word }`. A program ending in M99 without M30/M02 returns no feed findings. `analyzeArcsInDocument` walks source order and returns only `arcs`. |
| Authored address words | `parseWords(codeLine, macroValues?, macroAliases?)` returns `{ letter, raw, value, start, end }` with exclusive end; pass offset-preserving masked text. It skips macro names, standalone bracket expressions, and multi-letter identifiers. A comma address (FANUC/Haas `,R` corner rounding, `,C` chamfer) keeps the comma in `letter` (`",R"`, `",C"`) and its range starts at the comma, so it is never read as the arc radius `R` or the C axis. Static consumers should limit checks to literal values; macro values require execution context. |
| Cycle-time report | `analyzeChronobladeRange` |
| Toolpath inspection | `analyzeVisionRange` |

Pass the machine's `defaultFeedMode` (the machine profile supplies it). A
caller that leaves it out gets feed per minute on a mill and feed per
revolution on a lathe, in both the motion rows and the status-modal state.

`formatNumber`, `formatTime` and `formatCompactModalNumber` (modal words such as S,
without trailing zeros) give hovers the same number text as report rows.

Calculated rows carry presentation-safe controller spelling. Use
`row.instruction`, `row.feedModeWord`, formatted spindle data, and
`result.motionDisplayWords`; do not reconstruct `G94/G95`, `G0`, or another
word from canonical state such as `feedMode` or `motionCode`.

Vision rows and `positionEvents` expose `lineNumber` (1-based), `cAxisMode` (undefined before an explicit
mode command) and `cAxisRetained` (profile reset disabled). Their points already
use the C0 lathe plane after cancellation, while start/end/position retain the
programmed C state. Mode transitions are projection events with no travel/time.
Vision motion rows identify the frames for `start` and `end` with
`startCoordinateSystem` and `endCoordinateSystem`. Frame keys are canonical;
`instruction` carries the controller spelling. Stops use the frame of the
last position, so a stop after G53 retains the commanded machine coordinates.

## Canned cycles

Catalog metadata comes from `MetaCannedCycles`; features must not execute its behavior scripts directly. Use the existing Motion Engine report APIs. Expanded cycle motion rows include `cycleId` and `cycleInstruction` while retaining source/Trace linkage. A cycle made of files gives the same rows; load `MetaCycleMacro` for its macro to run. Marker-only cycle rows have unknown time; they do not describe all controller passes. Documented-only entries have no runtime binding.

## Execution order

`MetaExecutionTrace` is the only control-flow executor. Use:

- `getExecutionTrace(document)` for the passive version-matched cached result;
- `getDetailedExecutionTrace(document, options)` for a report's per-occurrence
  data, shared between reports and read-only;
- `buildExecutionTrace(document, options)` for an independent snapshot;
- `getLineOccurrence(trace, lineNumber, occurrence)` and `getPathStep(path, step)`
  to read the passive trace's compact `executionPath`. Pass
  `{ path: trace.executionPath, step, readStep: getPathStep }` as `execution` to
  the cursor reads, after `advancePathWalk(document, options, "status" | "motion",
  execution, budgetMs)` returns true. Only use a path from a trace of the current version;
- `trace.jumps`, a Map of source line to a Map of target line to count, for every
  jump taken, `trace.returns`, the same for a call's line and the line its `M99 P` went
  on at, and `trace.stopLine`, where the run ended (`trace.stoppedOnArrival`: on a line
  it jumped to and didn't run);
- `trace.stop` when the run ended before the program did (an alarm, an error,
  the step cap or a repeated state): `{ line, message, problem, arrival }`.
  `message` says why in words, `problem` is the trace problem it came from (none
  for a `#3000` alarm), and `arrival` says how the main program reached that line:
  `{ jumps, olderJumps }`, its last few jumps as `{ from, to }` oldest first, and
  whether any came before them (none in a called program or at the step cap). A repeating or capped run caught in a main-program loop has
  `loop`, `{ top, back, jumps }` (the top line of the cycle, the line that jumps
  back to it, and the ordered `{ from, to }` jumps forming the outer cycle),
  in place of `arrival`. Undefined for a full run;
- `getAssumedMacros(trace)` for the macros it assumed, `{ zero, empty }`, and
  `getAssumptionPlace(trace, macro, lineNumber)` for the line of a called file one of
  `trace.assumptions`' lines stands for;
- `describeTraceStop(trace)` for the lines a report shows when it can't use the trace;
- `trace.problems` of kind `skippedCall`, macro calls the run went past; the trace is
  still usable;
- `trace.calls`, a Map of calling line to a Map of target (its line, or
  `"O1000 (O1000.nc)"` for another file) to how often it ran; `trace.stopCallLines`, the
  calling lines still open where the run ended; `trace.callsFromFiles`, a Map of a line of
  the document to how often another file called it; `trace.programFiles`, the lookups
  `MetaSubprograms.areProgramFilesCurrent` checks;
- `readProgramFlow(document)` for the N labels, `GOTO`s (also after `THEN` or `ELSE`, where
  the condition starts with `NOT`), `WHILE` loops (no `condition`
  for a `DO` without `WHILE`), `calls`,
  `programs` (one per O number) and program-end or alarm lines as written
  (`computed` targets have no `targetLine`);
- `addTraceObserver` to follow the passive run's executed lines. `visitLine`'s third
  argument is set on the first line after a macro call or its return changes the
  local macros, or a G66 sets its arguments; an observer that tracks macros must apply it.
  Its fourth is the place of a called file's line, the same object as in `entry.external`:
  keep such a line's results by it, not by the calling line;
- `findTopLevelKeyword(text, keyword)` for where `THEN` or `ELSE` splits a line;
- `includeExecutionEntries` for occurrence order;
- `includePlaybackData` for playback deltas;
- `entry.call` (`{ kind: "call" | "repeat" | "return", name, pass, repeats }`, with
  `ownLocals` on a macro call, or `{ kind: "skipped", message }` for one not found) and, for a
  line of another file, `entry.external` (`{ name, uri, lineNumber }`, zero-based line).
  `entry.lineNumber` is then the calling line, so never read its source text from the
  document: use `sourceLine`. Its `codeLine` has the file's own macro names as numbers.
  Report rows carry `external` too, and whatever names a line shows `O2000.nc:4`;
- `includeDecompositionData` for resolved control decisions, assignments, and
  termination metadata.

Decomposition may prompt for missing inputs, but it feeds those values back to
`getDetailedExecutionTrace` and formats the returned occurrences. Features must not
implement their own `IF`, `ELSE`, `ENDIF`, `GOTO`, `WHILE`, loop, alarm, or repeated-state walk.
Both passive and explicit builds use `kaijuNC.trace.maxExecutionSteps` by
default. An explicit `maxExecutionSteps` option is reserved for targeted runs
and tests; feature consumers should leave it unset.
When a trace occurrence supplies `effectiveCodeLine`, motion consumers must
interpret that selected executable text while retaining `sourceLine` for source
presentation.

## Tool and display models

- Use `getProgramSections(document, keepLines)` from `MetaProgramSections` for N
  sections and tool groups; don't rescan for N labels to outline a program.
- Use `getToolRanges(document, getMotionOptions(document))` and `TOOL_COLORS` from `MetaToolModel`; tool
  expressions already use the shared macro engine.
- Use `MetaHumanFormat` only after calculation. Formatting must never feed back
  into geometry, timing, comparisons, or state keys.

## 1.0 stability rule

After 1.0, new tools should render, filter, combine, or interact with these
read models in new ways. Meta may receive correctness fixes, new controller
profiles/bindings, and backward-compatible result fields. A new Meta subsystem
requires a capability that at least two independent consumers genuinely need
and that cannot be expressed through an existing owner.


File Settings consumes owner-provided `getChronobladeSettingsSnapshot`, `getVisionSettingsSnapshot`, and `getOrphanSettingsSnapshot` functions. Saved feature storage remains private to each owner. `getDocumentMachineSettings` exposes saved machine selections and inherited/overridden work offsets without recreating resolution logic.

An explicit missing G-code ID returns an unavailable profile with empty binding
tables, retaining that ID. Only an omitted ID uses the default FANUC profile.
Shared motion APIs return no motion/modal/arc results for unavailable profiles;
range results expose `profileError` and Chronoblade total time is NaN. Report
consumers must show the repair state instead of interpreting empty rows as zero.
`getMachineProfileState(document)` exposes independently valid machines and
per-ID errors; editors continue strict whole-list validation before saving.
