# Meta Shared Capability Module

**Sources:** root-level `src/Meta*.js` and `src/MetaModalDefs.json`

## Responsibility

Meta is the shared, non-product-UI layer. It owns reusable G-code
interpretation, models, configuration profile definitions, protected-text
helpers, and human display formatting. Meta is a module even though it is not
in a folder: its common contract is that feature modules consume its results
rather than replicate its capabilities.

| Component | Owns | Consumers |
| --- | --- | --- |
| `MetaMacroInspection.js` | Static macro definitions/references and header defaults, undefined uses, unused definitions, macros outside a machine's list (`inspectUnlistedMacros`), alias grouping, ignored ranges and source occurrences | Orphan Killer, Alert |
| `MetaMotionEngine.js` | Modal state, motion geometry, execution-order arc, feed, corner and machine safety checks (`createMotionCheck`), which blocks move (`isMoveBlock`), system-variable values (`createSystemMacroReader`), cycle/time and distance summaries, shared report rows including Chronoblade custom timing events, status-modal read model, and the state at a line for code written there (`getProgramStateAtLine`) | Alert, Sense, Vision, Chronoblade, Coil, Execution Trace |
| `MetaMotionTransforms.js` | FANUC 0i-F mill coordinate transforms (`G68`/`G69` rotation, `G51`/`G50` scaling, `G51.1`/`G50.1` mirror image, `G16`/`G15` polar coordinates), rewriting block words into tool coordinates | Motion Engine |
| `MetaKinematics.js` | 5-axis mill rotary kinematics (`rotaryAxes` table/head chains and their validation, `G43.4` TCP conversion, `G53.1`/`G53.6` orientation) and FANUC `G68.2`/`G68.4` tilted working plane geometry (forms P0–P4) | Motion Engine |
| `MetaExecutionTrace.js` | Sole control-flow execution pass including subprogram and macro calls, jump and call counts, and the program's flow as written (`readProgramFlow`), including literal and computed GOTO targets, WHILE, inline IF, and nested IF THEN / ELSE / ENDIF branches; debounced, sliced and reusable passive runs with observers, the shared detailed trace, occurrence stream, macro history, initial-value overrides, assumed-zero inputs, safety state, and execution-to-formatted-line mapping | Trace, Decomposition, Sense, Vision, Chronoblade, Alert |
| `MetaSubprograms.js` | Reading calls and returns (M98, M97, M99, G65, G66, G67 and arguments), the programs in a file, each program's N labels (`createLabelReader`, `buildLabelMap`: after an optional `/`, and not a parameter number between G10 L50 or L52 and G11), finding a called program's file (the document's folder, then the machine's `subprogramFolder`), and the call at a position and where it goes (`findCallAt`). An open file is read from the editor, stamped by the document that is open and its version. Runs nothing | Execution Trace, Macro Inspection, Sense, Alert |
| `MetaMacroEngine.js` | Macro aliases, assignment tokenization, header defaults, expression evaluation, normalization, value resolution, and macro lists such as `1-33, 1001-` (`parseMacroRanges`) | Alias, Trace, Sense, Decomposition, Orphan Killer, Tool Model, Motion Engine, Macro Inspection, Machine Mode, Alert |
| `MetaProgramSections.js` | N sections and tool groups (`getProgramSections`), including which N lines matter in a fully numbered program | Sense (Sticky Scroll symbols), N Map, Vision |
| `MetaToolModel.js` | Tool identity (`getToolKey`: a lathe's offset digits and leading zeros aren't part of it) and ranges, the tool a block calls (`findToolCall`), whether M6 changes it (`changesToolOnM6`, `createToolReader`) and stable tool colors | Rangefinder, Warpaint, N Map, Motion Engine, Program Sections |
| `MetaMachineCommands.js` | A machine's own command codes (`nonMotionCodes`): list format and conflicts, each code's optional name and modal group (`nonMotionCodeLabels`), which blocks and words are a command, each command's words, and the optional turret position after one code. Never what a command does | Machine Mode, Motion Engine, Tool Model, Alert |
| `MetaMachineUnits.js` | A machine's own rates and lengths in the units of the program (`withProgramUnitRapidRates`, `withProgramUnitLengths`) | Motion Engine, Machine Mode, Chronoblade |
| `MetaTextRanges.js` | Comment and angle-bracket protected ranges plus offset-preserving masking (a `<` or `>` inside a comment protects nothing); `maskDeletedBlock` for the block delete switch; `findBlockSemicolon` and `maskSemicolonComment` for machines where `;` starts a comment; `findCommentValue`, the value a comment ends in | Features that scan code text; Macro Engine; Motion Engine; Alert |
| `MetaMachineMode.js` | Named machine-profile validation, defaults, per-program machine and mill/lathe persistence, the machine a packaged example brings, Settings fallback, and change notifications | Machine Mode, Alert, Sense, Vision, Chronoblade, Reconstructor |
| `MetaGCodeDialect.js` | Versioned canonical G-code operations, validated controller bindings, companion-word requirements, built-in profiles, and the live custom-profile registry | Machine Mode, Motion Engine |
| `MetaHumanFormat.js` | Formatting already-calculated values for UI, and the one reader of the `kaijuNC.display` decimal-place settings (`getHumanFormatOptions`) | Motion Engine, Sense, Vision, Chronoblade, Settings page |
| `MetaSettingDefaults.js` | Setting defaults, read from `package.json` (`getSettingDefault`); code never repeats a default as a literal | Every configuration reader |
| `MetaPalette.js` | Rapid, cut, cycle and axis colours; the G0/G1 syntax colours in `package.json` are tested against it | Vision, Chronoblade, Sense status bar, Settings pictures |
| `MetaWebviewLocalization.js` | The translation overlay for webview pages: `localizeWebviewHtml` swaps the English strings a page lists for the loaded language's, and returns the page unchanged when there is none; `sentence` lists a sentence the page's script builds from pieces; `findUnusedStrings` is for the tests. Pure. See [Localization](localization.md) | Every webview page |
| `MetaText.js` | Translatable English for Meta modules without calling VS Code: `metaText(template, ...values)` returns the same English and remembers the template; `localizeMetaText(text, bundle)` translates such text where a feature shows it, values included, and returns it unchanged with no bundle; `getMetaTemplates()` lists the templates for the tests. Pure. See [Localization](localization.md) | `MetaMotionEngine`, `MetaGCodeDialect`, `MetaCannedCycles`, `MetaExecutionTrace`, `MetaMacroEngine`, `MetaMachineMode`, `MetaMachineCommands`, `MetaCycleMacro`, `MetaSubprograms` (writing); Sense, Alert, Vision, Chronoblade, Coil, N Map, Trace, Machine Mode, Settings (showing) |
| `MetaWebviewSecurity.js` | Random Content-Security-Policy nonces (`makeWebviewNonce`) and JSON that is safe inside a `<script>` element (`escapeScriptJson`) | Every KAIJU webview: Chronoblade, Vision, Orphan Killer, the G-code profile editor, Macro History, KAIJU Settings |
| `MetaReportSource.js` | Binds a report panel to the program and selected lines it was opened on (`createReportSource`); never falls back to the active editor. `noteEdit` keeps the lines on the same code, and `isDeleted` says that all of them were deleted. `getSelectedLines` reads a selection's whole lines | Vision, Chronoblade, N Map |
| `MetaModalDefs.json` | The order of the Sense bar's status groups | Motion Engine |

## Canned cycle ownership

`MetaCannedCycles/` owns cycle variants, conventional commands, parameter state, and generated moves. `MetaGCodeDialect` owns their actual profile bindings; `MetaMotionEngine` calculates geometry/time from their generated moves. `MetaCycleMacro.js` runs the macro of a cycle that is a card and a macro file; load it wherever such cycles must run. Every lathe cycle is one of these: `MetaCannedCycles/lathe/cards.js` owns what a lathe card means, and `lathe/shape.js` the geometry of cycles that cut to a shape. See [Canned cycles](canned-cycles.md).

## Boundary

`MetaMacroEngine.buildInitialMacroDefaults` accepts equivalent trailing
`{number}` and `[@number]` header defaults, such as
`(#100 = Diameter [mm][@150.000])`. Both use the existing alias/header discovery,
numeric-literal restrictions and precedence. A marker may instead hold one
numeric macro (`[@#100]`, `{#100}`), which takes that macro's resolved header
default; unresolved references and loops give none. Trace and Decomposition consume
this shared result rather than parsing default markers themselves.

`MetaMachineMode` validates and persists the optional Boolean
`requiresPercentDelimiters`, defaulting it to false for Generic Machine and
legacy profiles. Reconstructor consumes it as a formatting default; delimiter
insertion itself stays in Reconstructor.

The machine's `rapidRateUnits` (`program`, the default, `mm` or `inch`) says
what unit its rapid rates are in. The engine tracks `G20`/`G21` in
`state.programUnits` (the non-dialect units group) and
`MetaMachineUnits.withProgramUnitRapidRates` converts linear rapid rates for the program's
units before timing a rapid. Feeds are always in program units, C rates in degrees.

`MetaMachineUnits` also decides, without a setting, when a machine's numbers can only be
millimetres in a `G20` program: a rate over 5000, and lengths when the rates are metric and
one is over 150. Its thresholds are what no machine reaches in inches. It never changes
anything for a metric program or one that doesn't say. Existing inch machines keep their
meaning, so don't lower the thresholds or infer the unit of lengths from `rapidRateUnits`
alone. After a change of units, `state.positionUnits` keeps the first position's units and
`describeUnitSwitch` puts a note on each later move; Alert shows it once, on the change.

The machine's `semicolonMode` (`endOfBlock`, the default, or `comment`) is
passed in the motion options. `MetaMotionEngine.maskCodeLine` masks a `;`
comment for every walker, `MetaExecutionTrace` masks it through
`getSemicolonMode(document)`, and Alert masks it before its line checks. The macro
header scan, the tool ranges, Alias's state and the orphan report skip it too; a naming
comment after a `;`, as in `#100=5. ; (DEPTH)`, still counts. `MetaMacroEngine` asks
`MetaMachineMode` through `setSemicolonCommentReader`, because the dependency goes the
other way. In
`endOfBlock` mode the engine still reads one block per line;
`describeNotSimulatedBlock` returns a `secondBlock` note for words after a `;`.

`MetaMotionEngine.parseWords` exposes the existing shared address-word scanner
for static consumers such as Alert's profile-binding check. Comma addresses
(`,R` corner rounding, `,C` chamfer) are returned as their own letters, never
as the arc radius or the C axis.

`MetaMotionEngine.planCorner` plans a corner from its block and the next block:
the shortened end of this move, the rounding arc or chamfer, and the shortened
start of the next. `state.position` stays the programmed corner, so arc
validation and incremental moves are unaffected. `estimateMotion` returns the
corner as `estimate.corner`, timed at its own block's feed; Vision and
Chronoblade add it as a separate row. The reports and the hovered block look
ahead (`planCornerAhead`, through Trace entries when tracing); cursor walks and
`createMotionCheck` wait for the next block (`notePendingCorner`). Blocks with
only N/O words are looked past. Moves within 1 degree of straight on get no
corner. Both moves must be G1/G2/G3 in one plane and work frame. Lathe straight
moves use X-Z without G18. Sizes are physical (radius) lengths. `,C` beside an
arc is refused. A refused corner is drawn sharp with a warning. On a lathe `readPlainCorner`
turns a plain `C` or `R` that can only be a corner into `,C` or `,R` in the block's own words, after
its modal words are read (`applyModalState`), so every walk sees the same words. `state.usesCAxis`
remembers that the program turned C as an axis.

On a mill whose program has an M6, `T` only selects a tool and the block with M6 changes
to it (`changesToolOnM6`); on a lathe, or without an M6, `T` is the change. A pass reads
the blocks it runs through `createToolReader`, which keeps the selected tool. Pass
`getToolRanges` options with the machine type (`getMotionOptions(document)`). A range
whose `T` came on an earlier line has that line as `calledAt`.

`createMotionCheck` holds Alert's arc, missing-feed, unapplied-corner and machine safety checks
and follows the passive trace's executed lines, supplied by `MetaExecutionTrace.addTraceObserver`. Callers mask
protected text first and retain its source offsets; macro evaluation requires
the relevant execution context. See the data-access contract for returned fields.

The optional Safety checks use the motion interpreter's unit, feed, RPM, cycle
and path calculations. A fixed RPM request is checked before capping. CSS RPM
uses path extrema and the effective cap. The missing limit check requires an
authored limit in effect and uses the active controller binding in the finding.
`applyModalState` tracks commanded spindle start/stop independently for the main
spindle and live tool in `state.spindles` (`noteSpindleCommands`), and avoids assuming what a
skipped call did. The checks and the reports' times read it. Stopped
spindle findings based on the initial state are withheld for standalone
subprograms that can inherit it.

`isRevolutionFeed` says whether a move goes by the spindle for certain: a thread, or a feed per
revolution the program chose. With that spindle stopped by the program (`isRevolutionFeedStopped`)
`estimateMotion` gives no time or RPM, and a warning. One the program never started keeps its time,
since the lines read may be part of a program.

Tool change Z measures in the frame `toolChangeZFrame` names: the active work
frame, one of G54-G59, or G53. It remembers the frame Z was last reached in, and reads Z in another
frame only when the first frame placed it on the machine at the time (G53, or a
Z offset entered or set by the program) and the selected frame is placed now;
`readWorkPosition` uses the same placement rule. Each extended work offset
selection is its own frame and is never placed.

`MetaMachineMode` owns reusable `workOffsets` and shared document overrides.
`normalizeMachineWorkOffsets` validates finite signed X/Y/Z/C values for G53-G59.
`getDocumentWorkOffsets` returns an override or undefined; it reads shared
`kaijuMachineMode.workOffsetsByDocument` first, then legacy Vision storage.
`saveDocumentWorkOffsets(document, offsets)` saves or clears an override,
migrates the legacy entry, and emits `onDidChangeWorkOffsets` for report refresh.
Machine-change events remain separate so offset edits do not reset view planes.
`MetaMachineMode` normalizes the machine profile's signed X/Y/Z
`workReferenceShift` and supplies it separately from the resolved work offsets.
`MetaMotionEngine.getWorkFrameDisplayOffset` applies the shift to G54–G59
when converting between frames, including the chosen display reference.
Vision uses the same helper for the starting zero lines.
`analyzeVisionRange` also returns `workFrameOrigins`: each frame's display offset
when its first reported move runs, including programmed offset writes.

`MetaMotionEngine` rebases position into the destination frame before computing
travel/time, preserves physical axes across frame changes and non-modal G53,
and projects C offsets into rotary rendering. Returned `pathCoordinateSystem`
identifies the calculation path's frame. Displayed start/end coordinates
retain their source/destination frames. Non-motion blocks preserve the last
position's frame, while coordinate writes update the position reading for the
affected frame. A move under an extended work offset is drawn in the last G54-G59
frame and says so; it has no length or time when an axis goes between that offset
and any other frame.

`MetaGCodeDialect` also defines reference moves and non-motion operations.
`MetaMotionEngine.expandReferenceReturn` expands G28, G30, G29 and G27
(`findReferenceMove`) into rapids on the named axes: through an intermediate point to
G53 zero (G28) or to the machine's `referencePositions` (G30), back through it (G29), or
straight to the position (G27, not checked). A G30 axis whose position isn't set becomes
NaN in `state.position`: lost, which estimates, rows and `#5001` report as unknown until
an absolute word gives it again (undefined is an axis never given one). On lathes U, V, W, C
and H are named axes too; C can't be lost, so a G30 of it only warns. A hover gets the
steps as one estimate (`referenceMove`). A dwell's X or U is a time in every pass:
`applyPositionUpdate` ignores the block. `getActiveMotionCode` gives the motion code a block
moves at: its own, or the modal one. A G53 without its own is a rapid, as on FANUC, or with
the machine's `g53Motion` at `modal` the modal rapid or feed (a straight cut after an
arc). The modal code stays for the next block; `G53 G1` is kept as a feed move. Local coordinate
shift (G52) and position set (G92, lathe G50) shift every work frame (G54-G59) the way a
G10 rewrite does, keeping the physical position. They add to `options.frameShift`, so
`options.workOffsets` stays what the offsets themselves are. On lathes they shift C too, where a
C never given counts as 0. Operations marked
`notSimulated` or `transform` (rotation, scaling, mirror, polar coordinates,
subprogram and macro calls, cycles that are only recognised) are never read as motion;
`getNotSimulatedOperation` lets Vision mark them, Chronoblade emit unknown-time
rows for calls and cycles, and Alert add information notes (not for
calls, which Trace follows; with execution entries a followed call gives Vision
`subprogramEnter`/`subprogramLeave` marker rows instead). Active transforms
are kept in `state.activeTransforms` and reported on every move while on.
What a block says that the engine can't read (an unclosed bracket, a letter O for a zero,
non-ASCII characters) or doesn't follow (a lathe's B axis) is a warning on the block's first
move or marker in Vision and Chronoblade, and on its motion hover (`describeBlock`). A block
with no row of its own gets one (`addBlockNotes`): a `notSimulated` marker in Vision, unknown
time in Chronoblade. So does a block with a G-code
the machine's bindings don't have and an `I`, `J`, `K`, `R`, `D` or `Q`; without one it's taken for a setting.
A skip move (`motion.skip`, G31) is a feed move for its own block. `maskCodeLine` keeps
the touch in its comment as `[@value]` in the masked block, so every pass reads it
as a word (`@`); `readTouch` says where the move then stops, and `state.skipPosition`
holds #5061 and up. Trace masks with the same `maskCodeLine`, so editing a touch
reruns it.
Threading (`motion.threading`, G32/G33) is motion code 1 with `state.threading` on until the
next motion or cycle code: `F` per revolution in any feed mode. Inverse time feed
(`feed.inverseTime`, G93) is `state.feedMode` `inverseTime`: the block's `F` gives its time,
and `state.feed` doesn't outlive the block.
Cutter and nose radius compensation (the operations with `compensation`) is kept in
`state.cutterCompensation`. KAIJU never offsets the path; each move made while
it's on carries a note that the programmed path is drawn, not the tool centre.
Arc-centre mode (`arc.centerAbsolute`/`arc.centerIncremental`, `G90.1`/`G91.1`
where a machine binds them, unbound in the built-in tables) is kept in
`state.arcCenterMode`. Under absolute centres on a mill, `toArcOffsetWords`
turns the block's I/J/K into offsets from the start point before the shared
arc builder and validator run, so both see the same centre.
Each arc move is also checked with `validateArcGeometry`, the validator behind
Alert's illegal-arc check, at the same default tolerance
(the setting's package.json default): an arc the
control would reject carries an "Illegal arc: …" warning even when it can still
be drawn, such as centre offsets whose start and end radii differ. An arc whose
radius or centre isn't known is shown as a straight line with no length or time, and not
called illegal. Nor is one that only doesn't fit its start while an axis there is in
`state.unsureAxes`: after a value that couldn't be worked out or, as written
(`noteWrittenFlow`), after a jump, loop, call or O number. `MetaMotionEngine` applies mill coordinate transforms (`G68`, `G51`, `G51.1`, `G16` via `MetaMotionTransforms`), 5-axis rotary kinematics (`G43.4` TCP and `rotaryAxes`), tilted working planes (`G68.2`/`G68.4`, `G53.1`/`G53.6` via `MetaKinematics`), independent-axis dogleg rapids (`rapidPath: "independent"` via `computeRapidBends`), exact planar/helical arc lengths with 256-step Simpson CSS arc integration, and physical `G13.1`/`G113` polar-exit positions (`hypot(x, y)` and `atan2(y, x)`).

`MetaMacroEngine.explainNumericExpression` is the single macro-arithmetic
evaluator: a small FANUC Custom Macro B parser (no JavaScript evaluation) with
FANUC precedence, degree trigonometry, FANUC angle ranges (below), two-argument
`ATAN` (`ATAN[0]/[0]` is a domain error, as the control alarms), FANUC negative-value
rules for `FIX`/`FUP`/`ROUND`, and `LN`/`EXP`/`POW`. It returns `{ value }` or
`{ value: NaN, error }`; `describeNumericExpressionError` turns the error into
user text. `evaluateNumericExpression` keeps its NaN-on-failure contract for
existing consumers. Trace owns conditions (comparisons joined logically by
AND/OR/XOR, compact spellings such as `#1EQ1` and `#1LTABS[#2]`) and reports every unevaluable
condition or assignment as a problem instead of substituting zero; division by
zero stops the trace like an alarm.

A macro value is a number, `null` when the macro is empty (vacant), or absent when
it is unknown. Empty reads as zero in arithmetic; `isVacantMacro` tells them apart
for EQ/NE, `evaluateAssignedValue` keeps an assignment of an empty macro empty, and
`parseWords` leaves out an address whose value is one empty macro. Don't test a
value with `Number.isFinite` alone where empty should differ from unknown. Values are
kept under the macro's number only (`setMacroValue`); a name reads its number's.
System variables are `isSystemMacro`; `trackMacros` in `MetaMotionEngine` sets the ones
a block reads from the state before it, for every pass that isn't given Trace's values.
Work offsets (`getOffsetMacro`, #5201 up and #5221-#5328) can also be set:
`applyOffsetMacros`, in every motion pass before the block's words, changes the work
offset as G10 does (`setWorkOffset`) or `options.externalOffset`, which is added to every work frame. A read
gives what the program set (`state.setOffsets`) or a non-zero entered offset.
`getMacroSources` is a block without the macros it only assigns, so setting a system
variable isn't reading it. A new motion pass must call `applyOffsetMacros` too.
`getLocalMacros` and `replaceLocalMacros` switch #1-#33 for macro calls. The machine's
`emptyMacros` (`empty`, the default, or `zero`) is applied to the values each pass
starts with (`applyEmptyMacroRule`): under `zero`, `#0` has the value 0 and no macro
is ever `null`, so no consumer needs to know the rule.
The machine's `signedAngles` (FANUC NAT, default off) is applied the same way:
`applyMachineMacroRules(macroValues, motionOptions)` applies both rules, and with
`signedAngles` on it sets `SIGNED_ANGLES_KEY`, a key no program can read or write.
Off, `ASIN` gives 270..90 (a negative angle plus 360) and two-argument `ATAN` 0..360;
on, -90..90 and -180..180. `ACOS` (0..180) and one-argument `ATAN` (-90..90, which
FANUC doesn't document) don't change. A pass's starting values get the rule, and so
do values rebuilt from a snapshot (`entry.macroValues`, `condition.macroValues`),
which hold only the macros a line reads: Decomposition uses the trace result's
`signedAngles`, the motion passes (`loadEntryMacros`) and `getToolRanges` use their motion
options, and Sense's definition table uses `getSignedAngles(document)`. Code that lists a
pass's macros leaves the key out, as it does `#0` (`isMachineMacroRule`).

`wordRounding` is applied the same way: how many places ROUND keeps in each word, or
undefined for a whole number everywhere (`getWordRounding`). A caller that evaluates a
word's value uses `evaluateWordValue(letter, text, ...)`; `evaluateNumericExpression` is for
macro maths and the arguments of a macro call, where ROUND is always a whole number. K is
a length in an arc and a count in a drilling cycle, so its word also has `count`, with
ROUND as a whole number; `getRepeats` reads it.

`MetaMacroEngine.memoizeByText` is the bounded cache for work that depends only
on source text (expression tokens, direct macro reads, assignments, and Trace's
condition splitting). Cached results are shared and must not be mutated. `getDirectMacroReads` is the
cached list of a text's direct macros (null when one is indirect).

`MetaMacroEngine` resolves indirect numeric variables such as `#[#100]`,
computed addresses such as `#[#100+1]`, and nested indirect reads. The same
resolution applies to assignment targets, motion/modal words, tool expressions,
Trace conditions, and Decomposition output. Indirect addresses must evaluate to
non-negative safe integers; invalid or missing addresses remain unresolved.
No controller-specific variable range or fractional-address rounding is inferred.
Trace retains the actual assigned variable in `assignments[].resolvedMacro`,
and includes dereferenced variables in occurrence values, histories, and playback
deltas. Its existing assumed-zero policy also reports missing dereferenced inputs
when evaluating assignments and conditions.

Meta must not own webviews, editor decorations, command-palette flows, or a
feature's settings UI. It can expose data and pure-ish helpers that support
multiple consumers. `MetaHumanFormat` never participates in a calculation;
format after calculating. Motion timing must remain independent of rendering
sampling. Mask comments and angle-bracket text through `MetaTextRanges` before
performing feature-specific scans.

`MetaMotionEngine` keeps the profile-bound `G50 S...` limit as programmed state,
and combines it with a configured physical machine maximum for effective RPM.
The lower positive limit caps CSS and fixed-RPM timing. A machine maximum does
not create an authored G50 status entry or provide a missing spindle speed.
It does not infer a spindle limit from a `D` word, whose meaning is
controller- and context-specific.

The meaning of every modal code, from `G98` to `M08`, exists only in
`MetaGCodeDialect`: an operation's `statusGroup` is the group it belongs to on the Sense
bar, `statusOff` takes the group off it, `statusWord` is shown with the code,
`label` is its full name and `latheLabel` its lathe name (`getOperationLabel`), and
`shortLabel`/`latheShortLabel` are the names that fit the status bar
(`getOperationShortLabel`, which falls back to the full name). Each status entry
carries both `label` and `shortLabel`. `MetaModalDefs.json` is only the
order of the groups. An active cycle (group `cycle`) is shown in place of the motion mode
under it. Sense may apply a user-provided display name without changing the meaning.

Lathe polar interpolation is also dialect-owned: built-in lathe profiles map
`G12.1`/`G13.1` to shared polar enable/disable operations. While enabled,
`MetaMotionEngine` maps authored `X/C` (and incremental `U/H`) motion into its
Cartesian point stream, including sampled I/J and R arcs; Vision and
Chronoblade consume that same geometry.
The C angle at the start (`state.polarPreviousC`) is the shape's zero. Positions, lengths and
arc checks stay in the shape's own coordinates; only Vision's points are turned, in
`toVisionPoint` (`options.visionPolarAngle`, set for each block). A turned row has the whole
angle, C work offset included, as `turnedBy`.
On a Haas lathe (`isHaasLathe`: its table has Haas's own cycles) `state.polarInterpolation` is
`"haas"` instead of `true`: the program has X as a radius and Y as the second axis.
`readHaasAxes` turns those words into the lathe's own X and C where a position is made, so
positions keep the lathe's X mode throughout. The axis a lathe doesn't use there (Y, or C on
a Haas) gives a warning (`describeOtherPolarAxis`).
Centre offsets (`I`/`J`/`K`) are radius values on FANUC-family lathes, even when
X is programmed as a diameter, so `toArcOffsetDistance` uses them as written.
An omitted in-plane I/J/K centre offset is zero, including NLX-style polar
full circles such as `G3 I-6.`. Under a modal G2/G3 a block with only a centre
(`I-6.`) is the circle again (`isModalCircle`). An I/J/K arc whose start and end
are less than 1e-6 apart in the plane is a full circle.

Both built-in lathe profiles bind `M45`/`M46` to C-axis engagement and
cancellation. These operations are independent of polar interpolation.
`M46` resets the interpreted C value to zero by default (machine profiles can
disable the reset) for subsequent position displays. Vision geometry uses
the C0 lathe plane after explicit cancellation independently of the stored C
value, and restores angular placement on re-engagement. Vision receives position
events for Trace playback at cancellation and re-engagement blocks. Sense shows `M45` while
active and clears that modal entry at `M46`.

Cylindrical interpolation (`interpolation.cylindrical`, G7.1, lathes) is on while
`state.cylinder` is set, which also keeps what its end restores: the plane, and the feed
mode and feed unless that was per minute. `buildCylinderPath` draws an arc as a plane arc
on the unrolled surface, with the distance around in place of X (G18) or Y (G19), and
maps its points back to C; a line is an ordinary rotary move. `getCylinderFeedDistance`
is the length `F` is along. `withCylinderAxes` keeps C unwrapped and direct, and
`validateCylinderArc` serves the report warnings and Alert. Such an arc's geometry has
plane `CZ` and no centre or angles. Vision points on the cylinder also have `s`, the
distance around it. Haas's `G107` (`setHaasCylinder`, `cylinder.isHaas`) has its size in Q or R
and ends on its own; it changes neither plane nor feed mode. Its Y is the distance around, which
`readHaasAxes` turns into C, and its arcs are always in Y-Z and may use J and K.

A live tool (`liveTool.*`, bound to M13/M14 in the DMG MORI lathe table) keeps its code in
`state.liveTool` while it was started last. Its S goes to `state.liveToolRpm`, and
estimates then use that as a fixed RPM, leaving the spindle's own state alone and without
the main spindle's RPM limits. The spindle
stop also ends it when no live tool stop is bound. `getMachiningMode` names the way a
lathe is cutting (Turning, Live tool, C-axis, Polar, Cylinder R) for Sense's bar and
Vision's rows (`machiningMode`); it's undefined until the program uses anything but
turning.

Outside polar interpolation, lathe C words are angular degrees and H is an
incremental C move. The shared engine retains C in authored positions and
samples rotary sweeps for Vision, including simultaneous X/Y/Z motion. For
programs without an explicit C-axis mode command, authored C motion retains
the existing rotary inspection behavior. Physical
placement rotates the linear XY position about Z; diameter X is halved first.
C0 points along +X and positive C rotates toward +Y. Each commanded C or H
sweep uses its full signed angle, including multiple turns. After the move, the
tracked physical C angle is reduced to 0-360 degrees for the next block by
default; a machine profile can retain signed multi-turn coordinates instead.
A C that isn't in a G53 or G28 block keeps its turns in machine coordinates, so its work offset
brings the same angle back.
With wrapped coordinates,
an H720 move draws two turns and ends at C0; a following absolute C0 does not
draw an invented two-turn return. This is an inspection convention, not a
rotary unwind rule. Machine profiles can separately select direct, shortest,
positive, or negative equivalent absolute C routes; H and G91 sweeps preserve
their signed travel. Polar interpolation bypasses these angular choices.
For G1 moves outside polar interpolation, the default controller-feed model
treats each degree of C travel as one linear program unit. Mixed X/Y/Z/C feed
length is the vector of linear-axis travel and signed C travel; X keeps the
selected radius/diameter conversion. This feed length drives G94/G98
feed-per-minute and G95/G99 feed-per-revolution time estimates, including
fixed-RPM and CSS cases. Chronoblade reports this controller-feed length for
those moves, while Vision retains physical swept distance and geometry. It is
not a surface-distance estimate. Rotary G0 and G2/G3 timing remains unknown
without controller-specific rates and interpolation rules by default. A mill's A, B
and C follow the same rule on G1 (`noteRotaryMove`, `getMillRotaryFeed`), in every estimate; a
physical rule leaves them unknown, because the radius isn't. A
configured C rapid rate enables G0 timing using the longest physical linear or
angular axis travel/rate time. Optional linear axis rates use that same timing
model; without them, nonrotary G0 preserves distance/base-rate time. Rapids
are straight unless `rapidPath` is `independent` (`computeRapidBends`), and
no acceleration is inferred.
Rotary feed alternatives are scaled angular contribution, physical swept
distance, and linear-only travel. Physical G1 length and time integrate an
analytic rotated-linear path derivative with fixed numerical quadrature,
independent of rendering samples. Linear-only pure rotary time is unknown.

### Where a mill's tool is

`state.position` is what the program's X, Y and Z say: usually the slides, under `G43.4` the tip on
the part, and under `G68.2` its place in the plane. G53 is always the slides. The part is drawn as it
lies with every rotary axis at 0. Three rules keep these apart:

- A code that changes what X, Y and Z mean (`G68.2`, `G69`, `G53.1`, `G43.4`, `G49`, a turn in a
  tilted plane) goes through `keepSlides`: the slides stay, and the position is read again.
- `getPlacement` describes how a move lies on the part, and `samplePlacedPath` and `placePoint` use
  it to place the points. Lengths and times come from the path before that.
- `transformBlockWords` rewrites a block's words **in place**. Words that are kept and read more than
  once (a macro's blocks, a loop's lines, the next block of a corner) need `copyWords` first.

What can't be applied is in `state.refusedTransforms`, and every move after it says so. Notes wait in
`state.lastTransformWarnings` for the next move, so a block between doesn't lose them; Alert reads
`state.blockTransformWarnings`. `G49` leaves the last `H` in place, because the tool in the spindle
is still as long; `M6` clears it.
Turret timing uses profile station count and indexing direction for circular
routes, with the existing numeric gap fallback when station count is unknown
or station identities are outside the configured range. Startup modes initialize
motion and status state; authored operations override them. Human position
formatting includes C when available.

Machine Mode is saved in workspace state by source-document URI when selected
from the KAIJU Machine menu. That per-program profile, including its
radius/diameter X convention, overrides the Settings value for every consumer.

The selected or inferred Machine Mode determines the X convention. The legacy
`kaijuNC.chronoblade.xAxisMode`, `kaijuNC.sense.xAxisMode` and `kaijuNC.vision.xAxisMode`
settings change nothing; they are retained only for Settings compatibility.
For unassigned programs, the default `auto` setting performs conservative
comment-masked source inference; confident results are marked as inferred in
the shared read model, while ambiguous code retains the Lathe (Diameter)
fallback. A specific `kaijuNC.chronoblade.machineMode` setting overrides
inference.

The same per-program record stores a G-code interpretation profile. Programs
without one use `kaijuNC.gCodeDialect.defaultProfile`, which defaults to
`FANUC / ISO` and may name either built-in profile or a custom profile. The
built-in `FANUC / ISO` profile binds feed/min and feed/rev to `G94` and `G95`.
The built-in `DMG MORI` profile binds those functions to `G98` and `G99` in
turning mode while retaining ISO mill feed modes and mill canned-cycle return
meanings.

Work-frame selection is dialect-owned through `coordinate.work1` to
`coordinate.work6`, with G54-G59 defaults in both mode tables. Each operation
selects a stable G54-G59 offset slot in MetaMotionEngine. The profile spelling
appears in Sense; rebinding or unbinding never falls back to a literal selector.
An optional `workOffsetWrite` on the coordinate-setting binding supplies the L
value, P-to-slot map, and replacement or increment rule. MetaMotionEngine
applies the write to its run-local offsets after resolving the block's modal
state. It rebases the current coordinates while preserving physical position.
Coordinate-setting axes are excluded from motion and canned-cycle parameters.
An optional `toolOffsetWrite` (`l`, optional `wearL`, `radius` and `direction`
letters) on the same binding lets MetaMotionEngine read a matching G10 as a tool
offset or tool wear offset write:
it reports the P offset number, X/Y/Z values (U/W as adding to X/Z), nose
radius and tip direction as the row's
instruction, with a warning for an unresolved value or missing P, and applies
nothing. Absent means the control's format isn't known, and such a G10 is passed over.

`MetaGCodeDialect` is a deliberately bounded rebinding layer. Authored G/M words
resolve to stable operations such as `feed.perMinute`, `motion.linear`, or
`spindle.rpmLimit`; `MetaMotionEngine` applies those operations. Bindings may
require a companion word and select its value, as the lathe RPM-limit binding
does with `G50 S...`. Profiles are declarative, validated for conflicts, and
schema-versioned. Each profile owns separate `bindings.mill` and
`bindings.lathe` keybinding tables. Canonical operations are the stable rows;
each cell contains a G/M-word binding or `null` when that function is unbound in
that mode. Assigning the same word to another operation uses last-assignment
wins and clears the previous owner's cell, except for a pair whose definitions name
each other in `sharesCodeWith` (coordinate system setting and the maximum spindle speed clamp, lathe G50). The exported binding/table builders
preserve that rule for the profile editor. A C-axis operation requires an M word;
the existing G operations require G words.

Built-in profiles are immutable. `compileMachineCodes(baseId, bindings, label)`
layers a machine's differences over a built-in set and registers the result under
an ID derived from its content; `MetaMachineMode.getMachineCodes(machine)` returns
a machine's codes. `setCustomGCodeDialectProfiles()` registers extra tables for
tests only and isn't backed by Settings. A table may have
only one binding for a numeric G/M word within a mill or lathe table, even when a
binding needs a companion word, other than that pair. The block's words tell the two
apart: the maximum spindle speed clamp needs S, and coordinate system setting needs an axis word
(`needsAxisWord`). A block with both resolves to both.

The supported consumer APIs and returned-field meanings are documented in
[`data-access.md`](data-access.md). Feature code should consume those read
models rather than importing private helpers or reconstructing authored words.

If only one feature needs a behavior, keep it in that feature. Promote it to
Meta only when it is genuinely reusable and has no product-specific UI policy.


`getDocumentMachineSettings(document)` returns a copy of the saved program selection plus the shared work-offset override (undefined means inherit). File Settings combines this with the existing resolved machine context.

Profile-resolution errors are explicit in MetaMachineMode's shared read model.
MetaGCodeDialect does not substitute FANUC for a missing explicit ID. Shared
motion consumers suppress calculations under `profileError`; report owners show
the repair UI. The machine page rereads effective saved settings.
