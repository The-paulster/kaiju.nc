# KAIJU Decomposition

**Sources:** `src/kaijuDecomposition/`

## Responsibility

Decomposition turns the shared execution occurrence stream into a readable
G-code trace for inspection and debugging. `MetaExecutionTrace` owns all
control-flow decisions; Decomposition owns interactive input collection,
trace output formatting, and its configuration reads. Its generated notes are concise,
single-line meta-comments: `/assignment` records resolved assignments,
`/comparison` records resolved macro values, the numeric test, Boolean result,
and the conditional body, and `/flow` records unconditional control flow and subprogram
calls and returns (Trace's `entry.call`). A note, warning or prompt about a line of a
called file names it there (`O2000.nc L3`).
In the initial comment section, a macro label ending in `{number}` or `[@number]` seeds a
shared Trace default—for example `(#109 Tool life counter 5 {0})` gives
`#109` the value `0` without prompting for manual input. Other unresolved
macro inputs are requested when the user explicitly runs Decomposition: first those
the path depends on, then those only a word reads (`X#500`).
The module also exposes the formatted output instruction and its exact,
one-based generated-document line number for consumers that need to identify a
specific execution occurrence.
Decomposition uses the shared `kaijuNC.trace.maxExecutionSteps` cap. It emits
output for every recorded occurrence without a separate output-line cap, so
consumers can map all completed occurrences to the generated trace.
A work offset set as a macro (`getOffsetMacro`) stays in the code with its value.
Every other write to #1000-#9999 is left out with a header warning (`warnLeftOutWrite`).
A label gets a line of its own, except on the first and last line of a shape a lathe cycle
names (`G71 P100 Q200`, `getShapeLabels`): the cycle finds the shape by them, so they stay on their lines.
A skip move's touch is written back as a comment with its value, `(TOUCH [@-3.2])`.

## Connections

- Uses `MetaMacroEngine` for shared macro aliases, numeric literals, and
  expression evaluation. Values rebuilt from Trace's per-line snapshots get the
  machine's rules from the trace result's `signedAngles` and `wordRounding`. A word on an
  entry with `hasArguments` is a macro call's argument, where ROUND gives a whole number.
- Uses its shared address-value tokens for indirect words such as `X#[#100]`
  and formats indirect assignments from Trace's resolved assignment metadata.
  Comparison notes include both address inputs and dereferenced variables.
- Uses `MetaTextRanges` when scanning source text.
- Consumes `MetaExecutionTrace` occurrence records, resolved conditions,
  assignments, termination state, safety problems, and selected effective
  inline actions. It never walks program control flow independently.
- Asks `MetaMotionEngine` which line numbers a cycle takes its shape from.
- Reuses Reconstructor formatting for output formatting rather than duplicating
  it.
  Disables profile-driven `%` insertion because trace occurrence line numbers
  must not be shifted by added program boundaries.

## Boundary

Decomposition explains execution; it does not own execution order, the general
formatter, Alias editing, live macro hovers, or cycle-time calculation. An
interactive run may collect missing initial values and rebuild the shared Trace
until its path is resolved. Passive consumers supply an existing enriched Trace
and never prompt.
