# Regression and example integration tests

`npm test` runs the fast Node regression suite. `npm run test:examples` runs
only the example-program checks. `npm run lint` runs ESLint across `src/` and
`test/` to catch undeclared identifiers, unused variables and dead code. These
use the shared Meta interpretation and feature APIs with a mocked VS Code API;
they do not contain another G-code parser.

`npm run test:coverage` runs the same suite with Node's coverage, writes
`coverage/lcov.info`, prints the files with the lowest line coverage, and fails
if any `src/` file is never loaded by a test (an explicit, commented
`KNOWN_UNLOADED` list in `test/coverage.js` holds the exceptions). Line
coverage counts a template string as covered once its function runs, so use
the figure as a floor, not a quality score. CI runs this on Linux.

Some suites deserve a note:

- `fake-vscode-host.js` is a recording fake of the VS Code host for tests that
  activate the real extension. Tests script the user's answers (`host.ui`),
  keep files in memory (`host.files`), and read back registered commands and
  providers, status bar items, decorations and messages. Settings writes fire
  configuration events as in VS Code. Extend it there, not in `helpers.js`.
- `languages.test.js` runs every screen in a made-up language where all text is
  translated: nothing may break, code KAIJU.NC writes stays as it is, and new
  text that isn't wrapped for translation fails. `localization.test.js` checks
  each language's files. `npm run l10n:compare-english -- <commit>` shows what
  changed in English since a commit. See [Localization](localization.md).
- `extension-activation.test.js` uses it to check that every contributed
  command and menu command is registered, and drives Sense's motion and macro
  hovers, bottom bar, N-label navigation and tool marks, the Trace item, and
  Format Document (provider and command).
- `sense-tooltips.test.js` checks every Sense tooltip against the HTML VS Code
  keeps in a hover, that program text is escaped, that its links run only Sense's
  own commands, and that its colours follow the editor's and stay readable on dark
  and light themes.
- `sense-accuracy.test.js` compares every motion hover in the examples and in
  programs written for the edge cases with Vision's and Chronoblade's rows.
- `subprograms.test.js` follows calls in one file and between real files in a temporary
  folder, through every consumer, including stops and retracing after a file changes.
- `called-files.test.js` covers how a file's name and lines are told in every tool, which
  file a number means, and retracing after edits behind a tab. `trace-flow.test.js` covers
  jumps after THEN and ELSE, settings that change while a panel has the focus, and what a
  stop says.
- `macro-calls.test.js` covers G65 arguments, local macros, empty values and skipped
  calls in every consumer.
- `unread-blocks.test.js` checks that what KAIJU can't read or doesn't follow in a line is said
  in Vision, Chronoblade and the motion hover, and that code it does read gets no such note.
- `modal-macros.test.js` covers G66, G66.1 and G67 in every consumer, with the Mitsubishi
  manual's examples; `system-variables.test.js` covers #4001-#4120 and #5001-#5043,
  `work-offset-macros.test.js` covers #5201-#5328 with the manual's examples, and
  `call-navigation.test.js` where Ctrl+Click on a call goes.
- `subprogram-folder.test.js` covers the search order and the subprogram folder;
  `skip-moves.test.js` covers G31, and touches in its comment, in every motion consumer.
- `sense-bar.test.js` checks the bar's codes against the bindings and against the system
  variables (`#4001`…) the engine gives, line by line on every example.
- `code-definitions.test.js` covers hover definitions and their Codex links.
- `feed-modes.test.js` covers inverse time feed (G93) and threading (G32/G33).
- `stopped-feed.test.js` covers feed per revolution and threads with the spindle stopped, in
  Alert, Chronoblade and the hover; `safety-alerts.test.js` covers the Safety tab's checks.
- `mill-turn.test.js` covers the live tool, cylindrical interpolation with the Mitsubishi
  manual's examples, the current mode, and Vision's unrolled plane.
- `reference-returns.test.js` covers G27 to G30 and the machine's reference positions, and
  G50/G92 position setting; its cases follow the Mitsubishi manuals' descriptions.
- `usable-macros.test.js` covers a machine's macro list and Alert's check of it, for named
  and indirect macros.
- `coil-code.test.js` runs Coil's written code for every shape and setting through the
  shared engine and Alert, and its formulas with other macro values. `coil.test.js`
  drives the panel as a user would: reading arcs and blocks, changing them, loops,
  lathes, what is around the written lines, refused values, and the view's one edit.
- `quick-toggles.test.js` also checks that the Codex page lists every toggle in the menu.
- `vision-link.test.js` checks which run of its line each move is, what the caret
  marks, and stepping through overlapping moves by clicking, in the page and the panel.
- `vision-filter.test.js` covers Vision's Isolate: the lines meant, what they
  show, calls, and following edits, in the page and the panel.
- `vision-playback.test.js` checks that real-time playback's steps are Chronoblade's
  times on every example, and playing, pausing, seeking, speeds and unknown times.
- `vision-reports.test.js` covers what a report keeps over refreshes and playback, and when
  it no longer matches its program; `vision-panels.test.js` the Offsets panel, the playback
  list and dot, and the numbers shown; `vision-view.test.js` sizes, zoom, the wheel and
  pinned lists.
- `machine-units.test.js` compares an inch program with its metric twin on one machine, and
  checks which numbers stay as entered.
- `shared-modules.test.js` covers the shared text, number and position helpers through the
  features that use them.
- `machine-picker.test.js` drives the current-machine commands as a user would:
  the picker, presets, the shop folder, export/import and copy/paste.
- `fuzz-properties.test.js` runs 250 seeded random programs through every
  consumer (no throws, no hangs), runs a recursive FANUC Macro B grammar fuzzer
  across formatter idempotency, syntax preservation, toolpaths and macro values,
  pins nested bracket/skip/corner/scientific-notation edge cases and pathological
  parser nesting limits, and checks that Format Document is idempotent and keeps
  the toolpath of every example and several edge-case programs.
- `round-and-g53.test.js` covers the machine's rules for ROUND in a word and a G53
  without a motion code in Vision, Chronoblade, hovers, Trace, Decomposition, Coil and Alert.
- `metamorphic-invariants.test.js` checks semantics-preserving round-trips
  (Decomposition unrolling, Alias toggling, casing/CRLF/comments/packed words,
  and LinuxCNC `;` comment formatting) and runs a matrix of machine settings
  (`semicolonMode`, `emptyMacros`, `signedAngles`, `blockDelete`, and custom
  rebound G-code bindings) across consumers.
- `rangefinder-and-commands.test.js`, `coil-client.test.js`, and
  `ui-coverage-gaps.test.js` drive KAIJU Rangefinder, Sense's GOTO-fork alert
  watcher and call navigation, Reconstructor's interactive format command,
  Trace's status bar states, `MetaHumanFormat`, KAIJU Codex, KAIJU Alias's
  command flows, and Coil's webview client script (circle, arc, helix, spiral,
  dragging, playback and escaping).
- `generated-programs.test.js` writes 2,000 random mill programs (`generated-programs.js`) that use
  rotation, scaling, mirror image, polar coordinates, tilted planes, G43.4, turning tables and heads,
  dogleg rapids, arcs, corners and drilling cycles together. Each move's place, length, time, tool
  direction and shape is compared with a separate calculation, made with plain matrices and never with
  KAIJU's modules (`generated-checks.js`). `generated-rewrites.test.js` writes such programs again with
  macros, expressions, loops, subprograms and jumps, and formatted: the path has to stay the same, and
  Alert has to find nothing. `generated-lathe.test.js` compares turning programs with times added up in
  thousands of small steps.
- `generated-codes.test.js` deals every code KAIJU knows, on every built-in machine, into random programs
  and checks what is true of any program: every part of KAIJU can read it, Vision and Chronoblade agree,
  and reading it again or formatting it changes nothing. It doesn't know what is *right*.
- These print the seed of a program that fails. `KAIJU_SEED=123 node --test test/generated-programs.test.js`
  runs that one, and `KAIJU_GENERATED=20000` runs more of them. A new code belongs in the generator, and a
  bug one of them finds gets a small test of its own in `coordinate-transforms.test.js`, which also runs
  every mill cycle rotated, mirrored and scaled.
- `cycle-files.test.js` runs the example of every library cycle and compares the macros of KAIJU's own
  cycles with their scripts; `cycle-folder.test.js` loads, changes and makes a user's cycle files.
- `lathe-cycles.test.js` checks lathe cycles against the manuals' own examples, how a `P` to `Q` shape is read,
  and what the tool, the modes, Alert and Decomposition are like after them, as written and in Trace.
- `codex-examples.test.js` runs the `gcode` example on every canned-cycle
  Codex page and checks it behaves as the page's support label says: every
  hole or pass of a *Simulated* cycle is drawn and timed, a *Depth marker* shows its
  reason with unknown time, and a *Recognised* cycle gets the not-simulated
  marker and is never drawn as a move.
- `cross-feature-consistency.test.js` checks that features reading the same
  program agree: Alert's illegal-arc errors and Vision's arc warnings, the
  Sense bottom bar's motion code and work frame and Vision's rows, and every
  cycle or call Vision marks as not simulated being unknown time in
  Chronoblade. It pins one known gap (Alert doesn't check modal arc
  continuation lines) until that is decided.
- `performance.test.js` gives Trace, Alert, Vision, Chronoblade and Format
  Document a generous ceiling on a 20,000-line program and checks their time
  grows roughly linearly from 5,000 lines.
- `edge-behaviours.test.js` pins behaviours that mutation testing showed no
  other test protected (program end, WHILE exits, macro domains and brackets,
  arc direction, tool attribution, `G10` targets).
- `webview-security.test.js` scans `src/` so every webview script carries a
  nonce under a Content-Security-Policy; `codex-links.test.js` checks every
  Codex topic and relative Codex link resolves.

`test/example-contracts.js` holds reviewed expectations used by both Node and
real Extension Host tests. An inventory check fails if an example is added or
removed without updating those expectations. Expected diagnostics specify the
authored line, exact highlighted token, severity, and message meaning. Extra
diagnostics fail too. Expectations are maintained by review, not regenerated
from today's output or screenshots.

| Example | Required default Alert results | Additional checks |
| --- | --- | --- |
| 01 Reconstructor | Missing decimal on each of the nine whole numbers in its packed lines, but not on `x0` | T9/T606 normalization, documented formatting, alerts cleared after formatting |
| 02 Diagnostics | Missing GOTO999 destination, stray END2, duplicate N100, out-of-order N90, impossible R5 arc, first-use yellow #199 orphan caution | Undefined #199 and unused #190; applying all documented fixes clears both reports |
| 03 Syntax gallery | No default alerts with Mill/FANUC | Protected text, execution/finite geometry, expected unused calculation variables; mixed snippets are not controller-validity claims |
| 04 Rounded plate | No default alerts with Mill/FANUC | Three depths, four R5 corners per pass, R8 central circle, tools, cutting distance, one-second dwell |
| 05 C-axis/polar | No default alerts with Lathe Diameter/FANUC | Physical R20 quarter turns, two-turn sweep, linear polar rectangle, retained C90 orientation; unknown rotary timing remains explicit |
| 06 Macros | No default alerts with Mill/FANUC | Twelve X/Z positions and macro values at passes 1, 6, and 12 |
| 07 Showcase | No default alerts with Mill/FANUC | Seven facing lanes, R6/R9/R12 circles, four corner positions and three tools |

All examples also exercise generated Vision and Chronoblade scripts. Node checks
execute Vision's complete emitted Canvas renderer against a small DOM/Canvas
test double, including Dual View and forward/backward playback seeks. These are
behavior checks, not just searches for source strings.

## Real VS Code integration

Run `npm run test:integration`. The launcher uses `@vscode/test-electron` to
download current stable VS Code and launch an isolated Extension Development
Host. It copies the examples into a temporary workspace under `.vscode-test/`
and uses separate user-data and extension directories. Checked-in examples and
the developer's settings are not changed. On Linux, use
`xvfb-run -a npm run test:integration` when no display is available.

The host verifies real extension activation, `.nc` language recognition, that
every command in `package.json` is registered, published Problems diagnostics,
and the same reviewed analysis contracts. It opens and closes Vision, Chronoblade, and Orphan Killer for every
example and checks that inspection leaves the source unchanged.

The editor check opens a disposable `G83` block and verifies that the entire
`Q5.000` word renders in the default Q color. It saves a screenshot of the line.

Playwright attaches to this isolated VS Code's local Chromium debugging port
before report creation. The real webview's motion points, endpoints, tools, and
source/execution links must match the reviewed analysis. Vision checks also
require a real WebGL2 context, painted
pixels, no GL error, a populated motion table, Dual View, and forward/reverse
playback using the actual controls. Software WebGL keeps these checks usable on
CI machines. Screenshots are saved in the printed test workspace's `screenshots/`
directory for visual review; they are not automatically accepted golden images.

Chromium occasionally drops a synthesized click on a webview. Use the `click()`
helper in `test/integration/webviews.js`, which resends a click only if the
page never received it and logs each resend.

The integration suite also creates a retained-C fixture and machine profile in
the disposable workspace. With cancellation reset disabled, it asserts C90 is
retained while turning projects onto the C0 plane, and re-engagement restores
the C90 placement. The actual SVG connector endpoints, short dash pattern,
opacity, tooltip, and playback visibility are checked. Real scrubber seeks
verify the retained-C readout at mode-only blocks, turning moves, and a stop,
including backward seeks. A screenshot captures the turning state for review.

The programmed-offset fixture saves a shared X/Y/Z reference shift through
the machine profile editor and checks the resulting zero lines, G54 path and
G53 endpoint in the real Vision webview. The table shows the G54 write and P0
warning. The endpoint stays physically fixed across the write, and forward
and reverse playback recover the work coordinates for each occurrence.
The readout checks also cover a machine-coordinate stop after a G53 move and
the original assumed-start coordinates shown in the motion table.

An orphan-alert fixture verifies that numeric and named references covered by
Alias header declarations produce no cautions. It verifies one real Warning diagnostic for
repeated uses of an undefined macro, its source range and off instructions, and the
registered per-file toggle clearing and restoring diagnostics. Closing and
reopening the file preserves the off choice without editing the source. Node
tests additionally verify saved-state reload, Settings inheritance, file
isolation, ignored ranges and alias handling.

`KAIJU_VSCODE_VERSION` selects a particular VS Code version instead of stable.
`KAIJU_VSCODE_EXECUTABLE` selects an existing VS Code executable and avoids the
download. The default stable download must satisfy `engines.vscode` in the
extension manifest. Host artifacts remain under ignored `.vscode-test/`.

GitHub Actions runs the fast suite and real integration suite on Windows and
Linux (the Linux fast suite runs with coverage) and retains example screenshots
and the coverage report as workflow artifacts for seven days.
Integration testing needs VS Code download access unless an executable
is supplied; Playwright reuses VS Code's Chromium and downloads no browser.

## Regenerate the README pictures

With dependencies installed and FFmpeg (with libwebp) on your PATH, run
`npm run docs:media` to regenerate every README picture in `examples/` from
the real extension. Pass a group or scene to redo part of it, for example
`npm run docs:media -- coil`:

| Group | Scenes | Output |
| --- | --- | --- |
| `vision` | `scrub`, `playback` | `vision_demo.webp` (Dual View scrubbing), `vision_3d_playback.webp` (1× 3D playback with a slow orbit) |
| `macros` | `macros` | `macrohunter_demo.webp` (Sense and Macro Hunter on the same loop pass) |
| `lathe` | `sense`, `lathe` | `kaiju_sense_example.png`, `kaiju_sense_example_2.png`, `kaiju_vision_example.png` |
| `complex` | `complex` | `Complex_vision_example.png` |
| `nmap` | `nmap` | `nmap_example.png` |
| `coil` | `coil` | `coil_example.png` |
| `format` | `format` | `reconstructor_before_after.png` |
| `syntax` | `syntax` | `highlight_example.png` |

Each group runs in its own disposable VS Code Extension Development Host
(`test/integration/readme-media.js`), on a demo mill or lathe profile, with
programs from `examples/` and `test/integration/fixtures/`. Animations are
animated WebP, about a third of the size of the same clip as a GIF.

The lathe Vision capture sets Assumed start to the tool-change position in
`test/integration/fixtures/sense-demo.nc`.

Sense draws on VS Code's own hover, so the recorder sets
`editorHoverWidget.background` to `#0A0A0A` to match Vision's overlays. It
loads the local **Dark+ Pure Black (OLED)** theme extension and verifies it is
active before capture. If the theme is absent, the recorder uses the built-in
dark theme with black backgrounds. It runs without a display on Linux.
Set `KAIJU_VSCODE_EXECUTABLE` to reuse a VS Code executable or
`KAIJU_VSCODE_VERSION` to select the test build to download.

The pictures are left out of the extension package (`.vscodeignore`): `vsce`
points the README's relative image links at the repository on GitHub.

## Verification boundaries

These checks establish the listed expectations and UI interactions. Painted
pixels do not prove every label's layout, every possible program, performance
parity, or controller execution. Chronoblade and Orphan Killer receive real
command/lifecycle checks; their complete browser interactions are not covered.
Machine settings are explicit for each case, and optional Alert checks retain
their defaults. Example 05 uses G94, which is not a FANUC lathe feed-mode binding
(G98 is), so no numeric rotary timing baseline is asserted.

Profile reliability tests cover invalid unrelated entries, missing selected
machines/controllers, recovery, blocked motion results, scope-preserving saves,
shadowed settings, and draft offsets. The real host suite exercises offset
source labels, draft retention through profile changes, Apply/Reset, unavailable
profile UI/diagnostics, and the profile editor's save-scope label. Screenshots
are retained with the other integration artifacts.
