# KAIJU Warpaint

**Sources:** `src/kaijuWarpaint/`

## Responsibility

Warpaint draws the tool stripes in the editor gutter: every line of a tool's
range carries that tool's colour. Nothing else draws them.
`kaijuNC.syntax.toolDecorations.enabled` turns them on or off.

## Connections

- Uses `MetaToolModel` for tool ranges and colours.
- Uses `MetaMachineMode` for the program's motion options, and redraws when the
  machine or the file's language changes.

## Boundary

Warpaint doesn't parse tools, choose colours or change the program. The
stripe's icon is wider than the stripe because VS Code centres gutter icons; a
narrower one would move it. `test/warpaint.test.js` checks the exact icon.
