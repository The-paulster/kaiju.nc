# Meta Canned Cycles

**Sources:** `src/MetaCannedCycles/`; user reference pages in `codex/canned-cycles/`.

## Responsibility

The shared cycle module owns the cycle catalog, variant identity, conventional
G commands, support metadata, cycle parameter retention, initial/return planes,
and behavior-generated canonical moves. It has no VS Code dependencies.
MetaMotionEngine remains the common motion/modal integration point and calculates
geometry and time for generated moves. Cycle scripts must not duplicate motion math,
word parsing, macro evaluation, protected-text masking, or control-flow execution.

## Contract

- `getCannedCycles(mode)` lists mill/lathe catalog entries, including documented-only entries.
- `getCannedCycle(id)` retrieves a stable variant ID.
- `getCycleOperationDefinitions()` exposes entries with runtime handlers as dialect operations.
- `getDefaultCycleBindings(mode)` supplies conventional words for runtime entries only.
- Runtime entries implement `createState(entry, match, words, state)` and `updateState(cycle, words, state)`.
- Only a block that drills reaches `updateState` (`hasActiveCannedCycleOperation`). G4, G52, G92
  and transforms between holes neither drill nor change the cycle's values.
- `cycle.r` and `cycle.z` are positions. In G91, R is read from the initial plane and Z from R as
  the word is given, and a K or L count repeats the X/Y step. After K0 with an X or Y, that axis is lost.
- Optional `expand(cycle, words, state)` returns `{ steps, warnings }`. Each step contains a
  canonical `motionCode` and authored-coordinate `end` axis values. No dialect trigger
  is inferred from these generated moves. Warnings prevent expansion and make cycle time unknown.
- Input words are already parsed/resolved by MetaMotionEngine and MetaMacroEngine.
  Trace supplies occurrence order and macro state through the existing report APIs.
- Registry catalog entries do not import MetaGCodeDialect. The dialect imports registry
  metadata/defaults; the motion engine imports behavior, preventing dependency cycles.

Mill cycles G73, G74, G76, G81-G86 and G89 are **simulated** through one shared
engine (`common.js` `expandDrillFamily`, `simulatedCycle`): G17/G90 along Z,
without repetitions or parallel axes. A rotary word (A, B, C) drills another hole at the same X and
Y, and Chronoblade adds the index as unknown time. A behaviour selects the descent
(straight, `peck: 'full'` for G83, `peck: 'chip'` for G73), an optional dwell
(P milliseconds, or seconds when it's written with a decimal point:
`readDwellMilliseconds`, which `G4` uses too; dwell steps are `{ dwellSeconds }`, timed by Chronoblade and
skipped by Vision), and the exit (`'rapid'`, or `'feed'` back to R for boring
and tapping). `expand(cycle, words, state, options)` receives the motion
options, including the machine's `peckClearance` and `chipBreakRetract`. Peck
cycles need a positive Q and at most 1,000 pecks; each bottom is worked out from R, so a
depth that Q divides gets no extra peck from rounding. G87 (back boring) and G88
(manual return) keep the schematic depth marker with unknown-time rows.
Lathe G70-G76 entries are **recognised**: `recognised: true` makes them bindable
(FANUC / ISO lathe tables bind their common codes) without a behaviour script.
Their operation definitions carry `nonMotion: true` and `notSimulated: "cycle"`,
so MetaMotionEngine never reads their words as motion, Vision marks the block,
Chronoblade emits an unknown-time row and Alert an information note. Only entries
with `createState` run as cycles (`getRuntimeCycle`).

Recognised entries with `modal` stay on (`modalCycle` on the definition, `state.recognisedCycle`
in the engine): `"face"` (G83-G85) and `"side"` (G87-G89) drilling until G80 or a motion code,
`"turning"` (G90, G92, G94 in G-code system A) until a motion code. A later block with only a
position is another marked, untimed pass. `applyRecognisedCyclePosition` leaves the tool over the
hole, or at the start of a turning pass. In one block the last of a turning cycle and a motion code
counts (`G90 G0 X40.` is a rapid). `shared: false` keeps a code out of the built-in tables, where it
means something else on other lathes; the presets bind it.

Mill entries of this kind (Haas G12/G13, G47, G70-G72, G150; Hurco G84.2/G84.3) are in
`mill/recognised.js`, bound by those presets. `leaves` names the axes whose position isn't known
after a block that runs once; `applyUnknownEnd` loses them and those the block names, until the
program gives them again.

`K0` or `L0` only stores a drilling cycle: `expandActiveCycle` returns no moves. With X or Y in the
same block it stays an untimed row without a depth, because whether the tool goes there isn't known.

## Bindings and documentation

MetaGCodeDialect resolves controller words to stable cycle IDs. FANUC / ISO
pre-binds the runtime milling entries. DMG MORI keeps the former basic mill-cycle
recognition via the same entries. Existing custom profiles missing new cycle slots
inherit those mill defaults; explicit null remains unbound. Existing word assignments
are applied after defaults, so they retain ownership under the collision rule.
Validation rejects a mill cycle assigned in a lathe table. Profile replacement uses
binding-table identity to invalidate parsed-word resolution caches.

The machine page's **Cycles** tab lists the cycles for the machine's type (with
milling/lathe tabs for an automatic machine), a Canned cycles Codex link, and
per-entry Codex links. Entries show their common word and support level. It
renders documented-only entries as unavailable.
kaijuCodex opens packaged Markdown using allowlisted catalog IDs; it does not execute
cycle scripts or arbitrary file paths supplied by webview messages.

Each new variant gets a distinct stable ID, script, common command, mode, support
label, and Codex page (`codex/canned-cycles/<mode>/<family>/<name>.md`, named by
its ID). Every page carries one `gcode` example, and `test/codex-examples.test.js`
checks it against the page's support label, so a page can't promise more than
KAIJU does. A controller variant must not silently change an existing
variant's parameter contract. New bindings, behavior, and reference pages ship together.
