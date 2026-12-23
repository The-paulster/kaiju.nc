# Reconstructor

[Back to KAIJU Codex](README.md)

KAIJU Reconstructor formats the active G-code document. It standardizes code spacing, decimal presentation, tool words, comments, and loop indentation according to the selected options. It changes the document text, so the result can be reviewed in the editor before it is saved.

## Quick start

1. Open a file recognized by VS Code as G-code.
2. Run **KAIJU Reconstructor** from right-click **KAIJU Edit** or the Command Palette. The shortcut is **Ctrl+Alt+R** on Windows/Linux or **Cmd+Alt+R** on macOS.
3. In **KAIJU.NC Format Options**, select one decimal-place choice and optionally **Auto semicolon inserter**, then press Enter. Escape cancels without formatting.
4. Review the changed document, especially address values, tool codes, comments, and indentation.

VS Code's **Format Document** action also uses Reconstructor for G-code files. It applies the configured settings directly; the **KAIJU Reconstructor** command opens the options picker for decimal places and semicolons before formatting the whole document.

## What formatting changes

| Area | Behavior |
| --- | --- |
| Code words and spacing | Written G-code is uppercased and compact address words are separated; G and M codes receive consistent numeric presentation. |
| Decimal values | Configured address letters use the selected number of decimal places. Missing decimal points can be added when that setting is enabled. |
| H values | On a lathe, incremental C moves such as `G01 H90` gain the selected decimals; an H after same-block `G43`/`G44` stays an offset number such as `H01`, and the H of a call such as `M98 H21` stays an N number. On a mill every H outside a macro call is an offset number and stays as written. |
| Whole-number cycle words | Repeats (`K3`) of a mill's or lathe's drilling cycles, also on the lines after the cycle's own (`X20. K2`), but not a `K` beside `I` or `J`, the smallest peck on a Haas lathe, the passes of a lathe `G73 … R3`, a whole-number allowance in the first `G76` block (`R200`), the thread angle of a one-block `G76` (`A60`) and the Haas tap retract (`G84 … J2`) stay as written. |
| Macro expressions | Numeric values and operator spacing inside supported expressions are formatted. Named Alias macros such as `#finish_allowance` retain their spelling. |
| Tool words | Numeric tool codes can be normalized without inventing an offset, for example `T9` to `T09` and `T606` to `T0606`. |
| Comments | Existing comment text is preserved during code-word formatting. Nested comment parentheses are converted to square brackets inside the outer comment, unless one of them is never closed. |
| Data output | The text in `DPRNT[...]` and `BPRNT[...]` is left as written. |
| Indentation | WHILE/END blocks are indented using the selected leading-whitespace policy and detected indent style. |

For example, with three decimal places and tool-code normalization enabled:

```gcode
g1x1.z-2.5f.2
T9
T606
G01 H90
G43 H01
```

becomes:

```gcode
G01 X1.000 Z-2.500 F0.200
T09
T0606
G01 H90.000
G43 H01
```

The [Reconstructor example](../examples/01-reconstructor.nc) contains untidy source blocks for a longer before-and-after inspection.

## Options and settings

In the machine profile's **Machine** tab, enable **Requires % delimiters** to
add standalone `%` lines at the start and end when formatting. Existing outer
delimiters are reused and internal ones are preserved. The option defaults off
and applies to both **KAIJU Reconstructor** and **Format Document**.
Standalone `%` lines never receive semicolons.

The command picker changes **decimal places** and **Auto semicolon inserter** for that invocation. The other formatting rules come from the `kaijuNC.format` settings. **Format Document** reads those settings without showing the picker.

| Setting | Effect |
| --- | --- |
| `kaijuNC.format.enabled` | Enables the G-code Format Document provider. |
| `kaijuNC.format.decimalPlaces` | Default number of digits after the decimal point, from 0 to 9. |
| `kaijuNC.format.addMissingDecimal` | Adds decimal points to configured numeric address values when absent. |
| `kaijuNC.format.decimalAddressLetters` | Chooses which address letters receive decimal formatting; the default is `XYZUVWABCHIJKRF`. H is skipped after same-block `G43`/`G44`, on an `M98` call and wherever it is an offset number on a mill. |
| `kaijuNC.format.autoSemicolon` | Sets the command picker's initial semicolon choice and applies to Format Document. |
| `kaijuNC.format.normalizeToolCodes` | Enables numeric `T`-word normalization. |
| `kaijuNC.format.leadingWhitespace` | Chooses whether leading whitespace is preserved, preserves tabs and full soft tabs while removing stray spaces, or is normalized by loop depth. |
| `kaijuNC.format.softTabSize` | Sets how many leading spaces count as an intentional soft tab. |

The default leading-whitespace mode is `preserveTabs`. The other values are `preserve` and `normalize`. Auto semicolons are off by default. A named macro remains named through formatting; [Alias](alias.md) controls conversion between named and numbered macros.

## Commenting code out

**Ctrl+/** (**Cmd+/** on macOS), or **KAIJU Toggle Comment** in the Command Palette, comments out the lines of the selection, or the line with the caret. Pressing it again restores them.

```gcode
G01 Z-5. F100. (DOWN)
```

becomes:

```gcode
(/ G01 Z-5. F100.) (DOWN)
```

- Every line gets its own parentheses, because a comment can't span lines or hold another comment. A comment inside the line moves behind it.
- The `/` marks code that was commented out this way. Notes, and lines that were already commented out, stay comments when the lines around them are restored.
- With only comments selected and none of them marked, a comment that holds just words, such as `(G01 X5.)`, becomes code again.
- A line that starts with `//` is code to KAIJU: `/` is a block skip. Use the shortcut to comment it out.

VS Code's own **Toggle Block Comment** does nothing in G-code files.

## Interpretation limits

Reconstructor edits presentation, including numeric spelling and spacing. It does not evaluate macro values, validate motion, or translate a program to another controller dialect. Formatting can affect code conventions used by a particular control, so the changed document should be checked against the intended machine's requirements. [Alerts](alerts.md) covers supported static checks, while [Sense](sense.md) presents resolved editor context.
