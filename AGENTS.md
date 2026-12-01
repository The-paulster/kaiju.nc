# KAIJU.NC Agent Guide

KAIJU.NC is a VS Code G-code extension made from deliberately separate feature
modules. A feature owns one user-facing capability. It may consume an existing
shared capability, but it must not reimplement that capability inside its own
folder. This keeps behavior consistent between tools and prevents one feature's
fix from silently diverging from another's.

## Start here

Read [the module map](documentation/README.md) before changing code. Then read
the document for every module you will edit and any module whose public helper
you will call. [`documentation/meta.md`](documentation/meta.md) lists every
shared `Meta*` component and what it owns. `MODULE_DEPENDENCIES.md` is a
hand-maintained chart of local CommonJS dependencies; the documents in
`documentation/` explain the intended ownership and boundaries behind it.

## Testing

- `npm test` runs the fast Node regression suite.
- `npm run test:examples` runs only the example-program checks.
- `npm run test:integration` launches a real VS Code Extension Development
  Host. On Linux without a display, use `xvfb-run -a npm run test:integration`.

See [`documentation/testing.md`](documentation/testing.md) for details.
Expectations in `test/example-contracts.js` are maintained by review. Never
regenerate or edit them to match current output just to make a test pass; if
an expectation looks wrong, say so and let a human decide.

## Architecture rules

1. Keep feature behavior in its owning `src/kaiju*/` module. `src/extension.js`
   only activates and registers modules.
2. Use the shared `Meta*` components (root-level `src/Meta*.js`,
   `src/MetaCannedCycles/`, and `src/MetaModalDefs.json`) when a capability is
   shared. A consumer renders or presents shared results; it does not recreate
   the parser or calculation.
3. Where a module has an `options.js`, it reads that module's configuration
   only. Keep UI, parsing, storage, and rendering in their designated owners.
4. Prefer a narrow change in the existing owner. Create a new shared `Meta`
   capability only when two or more independent features truly need the same
   non-UI behavior.
5. Documentation is part of the change. In the same change, update the
   affected page in `documentation/` whenever code changes a module's
   responsibility, dependency direction, public helper or consumer contract,
   setting, command, or user-facing behavior. Also update
   `documentation/README.md` when the module list, ownership map, or routing
   guidance changes, and `MODULE_DEPENDENCIES.md` when the local CommonJS
   dependency graph changes.
6. Add a concise entry under `## [Unreleased]` in `CHANGELOG.md` for
   user-visible changes; internal-only changes do not need one. Do not bump the
   `package.json` version or create release headings unless asked.

## Boundaries that matter most

- Control flow (GOTO, including computed targets, WHILE, IF/ELSE/ENDIF) belongs
  to `MetaExecutionTrace`, the sole execution pass. Trace, Decomposition,
  Sense, Vision, Chronoblade, and Alert consume its results.
- Motion math and modal state belong to `MetaMotionEngine`; Sense presents it,
  Vision inspects it, and Chronoblade reports time from it. None of them
  interprets motion independently.
- Macro aliases and expression evaluation belong to `MetaMacroEngine`; Alias,
  Sense, Decomposition, Orphan Killer, tool modeling, and motion analysis are
  consumers. Static macro definition/reference analysis belongs to
  `MetaMacroInspection`.
- Tool identity, spans, and palette belong to `MetaToolModel`; decorations and
  reports consume its output.
- G-code text must be masked through `MetaTextRanges` before a feature scans
  protected comments or angle-bracket text.
- Controller bindings and G-code profiles belong to `MetaGCodeDialect`; canned
  cycle variants and generated moves belong to `MetaCannedCycles/`.
- Machine-profile defaults and the right-side configuration status belong to
  `MetaMachineMode`; cursor modal status belongs to Sense.

The documentation is an architectural guide, not permission to make broad
refactors. Preserve existing UX and make the smallest change that keeps the
contract true.
