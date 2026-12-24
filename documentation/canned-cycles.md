# Meta Canned Cycles

**Sources:** `src/MetaCannedCycles/`, `src/MetaCycleMacro.js`; user reference pages in `codex/canned-cycles/`;
the source of their pictures in `tools/cycle-pictures/`.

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

Mill cycles G73, G74, G76 and G81-G89 are **simulated** through one shared
engine (`common.js` `expandDrillFamily`, `simulatedCycle`): G17 along Z, without
parallel axes. The sequences are FANUC's (0i-F mill manual, B-64604EN-2/01, p. 38-70).
`checkCycle` gives the block's holes as `sites`: `K` or `L` of them, each a step further in G91 and at the
same place in G90, 1,000 at most. `drillSites` runs a cycle at each, from where the last one left the tool;
cycles made of files use it too. A rotary word (A, B, C) drills another hole at the same X and
Y, and Chronoblade adds the index as unknown time. A behaviour selects the descent
(straight, `peck: 'full'` for G83, `peck: 'chip'` for G73), an optional dwell
(P milliseconds, or seconds when it's written with a decimal point:
`readDwellMilliseconds`, which `G4` uses too; dwell steps are `{ dwellSeconds }`, timed by Chronoblade and
skipped by Vision), and the exit (`'rapid'`, or `'feed'` back to R for boring
and tapping, which dwells again at R: `dwellAtR`). `isBackBoring` is G87: past the part to R, up to Z, and
always out to the initial level. The shifts by Q in G76 and G87 aren't drawn, because a machine setting chooses
their direction. G88 leaves out the operator's time. `expand(cycle, words, state, options)` receives the motion
options, including the machine's `peckClearance` and `chipBreakRetract`. Peck
cycles need a positive Q and at most 1,000 pecks; each bottom is worked out from R, so a
depth that Q divides gets no extra peck from rounding. A block that can't be worked out keeps the
schematic depth marker with the reason, and an unknown-time row.
**Lathe cycles are all cards** (see [below](#lathe-cards)). Built-in entries come by maker, FANUC's first, then by code.
`shared: false`, a card's default, keeps a code out of the built-in tables, where it means something else on other
lathes; the presets bind it.

**Recognised** entries (`recognised: true`) are bindable without a behaviour script: Haas G12/G13, G47 and G150, and
Hurco G84.2/G84.3, in `mill/recognised.js`, bound by those presets. Their operation definitions carry `nonMotion: true`
and `notSimulated: "cycle"`, so MetaMotionEngine never reads their words as motion, Vision marks the block, Chronoblade
emits an unknown-time row and Alert an information note. Only entries with `createState` run as cycles
(`getRuntimeCycle`). One with `modal` stays on (`modalCycle` on the definition, `state.recognisedCycle` in the engine),
so a later block with only a position is marked too. `leaves` names the axes whose position isn't known
after a block that runs once; `applyUnknownEnd` loses them and those the block names, until the
program gives them again.

`K0` or `L0` only stores a drilling cycle: `expandActiveCycle` returns no moves. With X or Y in the
same block it stays an untimed row without a depth, because whether the tool goes there isn't known.

## Cycles made of files

A cycle can be two files with one name, so adding one needs no code: `NAME.kaiju-cycle.json` is the
card (`kaiju-cycle/1`: label, usual code, what each word means) and `NAME.nc` is a Macro B program
with its moves. `cards.js` checks a card (`makeCardEntry`, `parseCycleFiles`) and gives a normal catalog
entry with the ID `cycle.NAME`; names have an underscore, so no ID is ever one of KAIJU's functions
(`cycle.cancel`). KAIJU's own are in `library/`, named after what they do and whose they are
(`peck_cycle_haas`). The user's come from `kaijuMachineMode/cycleFiles.js` through
`MetaGCodeDialect.setCustomCycles`.

- `runs: "hole"` works like the scripts: the same checks, the approach and the `G98`/`G99` height are KAIJU's
  (`checkCycle`, `makeApproach`, `getFinalZ`), and the macro makes only the hole, from R. `runs: "once"`
  is over after its block (`cycle.once`) and starts and ends where the macro does. The drilling cycle
  that was on (`cycle.outer`) stays on, so each position in the macro is one of its holes.
- `expand` gives a `{ blocks }` step: the macro's blocks with their words worked out.
  `MetaMotionEngine.runCycleBlocks` turns them into moves on the cycle's own line, with modes of their own.
- `MetaCycleMacro` runs the macro in `MetaExecutionTrace` as a small program of its own, with the block's
  words as local macros (`WORD_MACROS`, as in G65; L and P as in G66.1) and four of KAIJU's
  (`EXTRA_MACROS`). It installs itself with `setCycleMacroRunner`, because Trace needs the motion engine and the
  motion engine needs the catalog. Runs are kept by their values, so holes that match run once.
- Nothing is guessed. A letter the card doesn't list, an unset variable, an alarm or an endless loop
  makes the cycle unsimulated, with the reason and the macro's line. After a failed `once` cycle no axis is known.
- A binding to a cycle whose files aren't there is kept (`keepMissingCycle`): its blocks are marked with the
  reason. A cycle once known stays known, because compiled machine codes can still name it.
  `getShopCyclesVersion` is part of the motion options, so results made with older files aren't reused.
- A library card with a script's `id` takes its place (Haas `G70`-`G72`). With `builtIn`, the script still runs,
  because it is faster, and the macro is there to start your own from; a test checks that both make the same moves.
- A library card's `example` gives a block and the moves or holes it must make. `test/cycle-files.test.js`
  runs them all, so a contributed cycle needs its two files, a Codex page and nothing else.
- `counts` lists letters that are whole numbers, for Alert's and Reconstructor's decimal points.

### Lathe cards

`mode: "lathe"` makes a card a lathe's. `lathe/cards.js` checks its lathe parts (`readLatheCard`), keeps its words
between blocks and expands a block; the user's page on them is `codex/canned-cycles/make-your-own.md`.

- `runs` is `hole` (until `G80`), `pass` (`G90`, `G92`, `G94`: again at every position until a motion code, and
  `isPass` on the definition, so in one block the last of the pass and a motion code counts) or `once`.
- X and Z always reach the macro as places, whether they were given as X, U, or in G91. `getSiteLetters` gives the
  words that move to a hole; an axis the card lists itself, as in broaching, is a word of the cycle.
- `firstLine` is the first line of a two-line cycle. Its values are kept in `state.cycleFirstLines` by cycle.
- `shape: "rough"` or `"finish"` cuts to the lines from P to Q. `readCycleShape` runs them in a copy of the state,
  forward from a roughing cycle and back from a finishing one, and gives moves. In the macro, `G71` and `G72` cut it in
  layers and `G70` follows it (`planShapeMoves`); the geometry is `lathe/shape.js` (`roughShape`, `followShape`), with X
  as a radius. A hollow is cleared to its bottom before the next one. A layer that takes the rest can be thin. One that
  lands on a flat goes on along it. Their `K`, `I` and `J` are how Mitsubishi differs: hollows left for the last pass,
  layers from above the shape (`startAtShape`), and pulling away along the cut.
- After a roughing cycle its shape lines are a drawing (`state.shapeAhead`, `enterShape`, `leaveShape`): they run in
  the state's place and it is put back after them, so hovers, the bottom bar and Alert's arc check still work there and
  no row is reported.
- KAIJU's own lathe macros run in FANUC's codes, whatever the machine's are. They get `LATHE_MACROS` too: X per radius,
  the thread pull-out (0 after a Haas `M24`) and its angle, the smallest thread cut, the side of the shape the tool is
  on, and with `keepsFeed` the feed from before the cycle.
- `ignoresSign` is a hole cycle whose R is a distance toward the hole whatever its sign (Mitsubishi, Mazak), `seconds` a
  wait not in milliseconds (Mach4), and `repeats` can be more than one letter (Mazak).
- A cycle that can't be worked out moves nothing. The tool is then where the control would leave it, where that is
  known (`applyUnsimulatedCycleEnd`).
- `startsSpindle` is for Alert: the control starts the spindle for the cycle.

Every cycle page in the Codex has a **Source** line: the manual, and the page where that code is described.
`test/codex-links.test.js` checks that it's there. Look the code up on the page before citing it.

Every card's `example` has its moves worked out by hand from the maker's manual, and `test/cycle-files.test.js` compares
them. `test/lathe-cycles.test.js` runs them again under every lathe preset, with that preset's codes. What a maker's manual leaves open is on the entry's
Codex page, and in [the sources](canned-cycle-sources.md).

## Pictures

`codex/canned-cycles/library/` has one page and one SVG per style of cycle, across all makers. Both are
written by `node tools/cycle-pictures/build.js` from `tools/cycle-pictures/cycles/`. A page or SVG changed by hand is
kept unless `--force` is given. `--out <folder>` writes there instead and leaves the Codex alone, to look at a change first.
`makers.js` names each control and its manual. `kaiju.json` there says which pictures show each catalog entry. A style's page tells
how controls move, not what KAIJU simulates. An SVG sits beside its page, because VS Code's preview loads
pictures only from the page's own folder. For the same reason the build copies the first picture in `kaiju.json` beside each catalog
entry's page and puts it on the page.

A known cycle that KAIJU can't draw yet has no catalog entry, but it does have a page, labeled **Not supported**, with the reason and what
Vision does with the line instead. `unsupported.json` lists those pages with the code each picture has there, and the build links them from the
picture's page. `test/codex-links.test.js` checks them. When a cycle gets a card, its page keeps its name and moves from `unsupported.json` to
`kaiju.json`. `own.js` draws the example on `make-your-own.md`. `tools/` isn't packaged.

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
its ID). A lathe card's page also lists its words, first line and codes. Every page carries one `gcode` example, and `test/codex-examples.test.js`
checks it against the page's support label, so a page can't promise more than
KAIJU does. A controller variant must not silently change an existing
variant's parameter contract. New bindings, behavior, and reference pages ship together.
