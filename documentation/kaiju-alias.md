# KAIJU Alias

**Sources:** `src/kaijuAlias/`

## Responsibility

KAIJU Alias owns the user command that toggles macro-alias comments and the
document-level alias mode state used by the right-side status indicator. Its
`options.js` owns Alias configuration reads.
Square-bracket annotations and curly-brace annotations are excluded from the
generated alias phrase/name while remaining in the source comment.

When header comments of two variables make the same name, `buildAliasEntries`
gives neither an alias and sets `conflictingAlias`, so every consumer reads
them as numbers. The command warns with both declarations.

Turning numbers into names leaves the header comments from
`MetaMacroEngine.findNamingComments` as they are, because names and copied
defaults (`[@#100]`) are read from the numbers in them.

A name needs a space or a symbol after it, so `#100` in `X#100Y#101` keeps its number. The
message counts those and names their lines, and the status shows a mix.

## Connections

- Uses `MetaMacroEngine` to parse aliases and evaluate shared macro forms.
- Uses `MetaTextRanges` to avoid protected text while editing/scanning, and
  `MetaMachineMode` for whether `;` starts a comment.
- `kaijuMachineMode` presents Alias mode status; Alert may consult Alias state.

## Boundary

Alias owns source editing and its mode semantics, not generic macro parsing or
hover/report presentation. Other features that need aliases must use the Macro
Engine rather than reproduce Alias command behavior.
