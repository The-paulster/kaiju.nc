# Conditionals and branches

[Back to KAIJU Codex](README.md)

KAIJU Trace understands structured macro branches and follows the path selected
by their current macro values. Vision, Chronoblade, and Decomposition reuse
that same Trace path, so a non-taken branch is not drawn, timed, or emitted in
the decomposed program.

## Structured branches

A structured block starts with a body-less `IF [...] THEN` and ends with
`ENDIF`. `ELSE` is optional.

```gcode
IF [#100 EQ 1] THEN
    #101=10
    G00 X500.
ELSE
    #101=20
    G00 X400.
ENDIF
```

When `#100` is `1`, KAIJU follows the first body. Otherwise it follows the
`ELSE` body. The `IF`, `ELSE`, and `ENDIF` lines organise the branch; the
selected executable lines supply the resulting macro values and motion.

## Inline branches

An action can follow `THEN`, with an optional alternative after `ELSE`:

```gcode
IF [#100 EQ 1] THEN #101=500
ELSE #101=400

IF [#100 EQ 1] THEN G00 X500. ELSE G00 X400.
```

For an inline branch, Trace retains the authored source line for reference but
passes only the selected action to motion analysis. The second example therefore
contributes either the move to `X500.` or the move to `X400.`, never both.

## More than two choices

An additional condition uses a nested block. KAIJU intentionally recognises
the explicit nested form, not an unverified `ELSEIF` keyword.

```gcode
IF [#100 EQ 1] THEN
    G00 X500.
ELSE
    IF [#100 EQ 2] THEN
        G00 X400.
    ELSE
        G00 X300.
    ENDIF
ENDIF
```

Nested blocks are matched correctly: an inner `ENDIF` closes only its inner
`IF`.

## Writing conditions

A condition compares two values with `EQ`, `NE`, `GT`, `GE`, `LT` or `LE`.
Comparisons can be joined with `AND`, `OR` and `XOR`. Brackets around each
comparison are optional, and so are spaces, so all of these work:

```gcode
IF [#100 EQ 1 OR #100 EQ 2] GOTO100
IF [[#100 EQ 1] AND [#101 GT 0]] THEN #102=1
IF[#100EQ1]GOTO100
N10WHILE[#1LT3]DO1
```

`OR` and `XOR` bind most loosely, then `AND`, then the comparisons, so
`[#1 EQ 2 OR #1 EQ 1 AND #2 EQ 2]` reads as `#1 EQ 2` or (`#1 EQ 1` and
`#2 EQ 2`). Add brackets whenever the intent could be read two ways. Two
comparisons with nothing between them, such as `[#1 EQ 1 EQ 1]`, are reported.

**When a condition can't be evaluated** (it divides by zero, uses a function
KAIJU doesn't evaluate, or has a typo), KAIJU treats it as false and lists the
reason under Trace problems, so a silently wrong branch never goes unnoticed.

## Macro math KAIJU evaluates

Assignments, conditions and bracketed addresses use FANUC Custom Macro B
arithmetic. Functions and brackets come first, then `*`, `/`, `AND` and `MOD`,
then `+`, `-`, `OR` and `XOR`. In plain arithmetic `AND`, `OR` and `XOR` work
bit by bit on whole numbers.

| Function | Result |
| --- | --- |
| `SIN`, `COS`, `TAN` | Angles in degrees |
| `ASIN` | Degrees, 270 to 90 going through 0, so `ASIN[-0.5]` is 330. The argument must be between -1 and 1 |
| `ACOS` | Degrees, 0 to 180. The argument must be between -1 and 1 |
| `ATAN[a]/[b]` or `ATAN[a,b]` | The angle of the point (b, a), 0 to 360, so `ATAN[1]/[-1]` is 135. `ATAN[0]/[0]` is an error, as on the control |
| `ATAN[a]` | Degrees, -90 to 90. FANUC's manual describes only the two-value form, so check this one on your control |
| `SQRT`, `ABS`, `LN`, `EXP`, `POW[a,b]` | As named; `SQRT` and `LN` need a valid argument |
| `FIX` | Drops the fraction: `FIX[1.7]` is 1, `FIX[-1.2]` is -1 |
| `FUP` | Rounds away from zero: `FUP[1.2]` is 2, `FUP[-1.2]` is -2 |
| `ROUND` | Nearest whole number, halves away from zero: `ROUND[-1.5]` is -2 |

`#0` is always empty, and `#100=#0` empties `#100`. An empty macro reads as zero
in arithmetic, but it isn't zero:

| | Empty | Zero |
| --- | --- | --- |
| `IF[#100 EQ #0]` | True | False |
| `IF[#100 EQ 0]` | False | True |
| `IF[#100 GE 0]`, `IF[#100 LE 0]` | True | True |
| `X#100` | Ignored: no X in this block | X0 |

A macro your program never sets could be empty or zero on the machine. KAIJU reads
it as zero, marks the assumption, and lets it match both `#0` and `0`. Arguments
left out of a [G65 call](subprograms.md#macro-calls-g65) are always empty. So is a
[system variable](subprograms.md#system-variables) KAIJU can't work out.

If your control counts an empty macro as 0, set **Empty macros** to *Same as 0* on
the machine page's **Machine** tab. `#0` is then 0 everywhere: both `EQ` tests above
are true, and `X#100` is X0. Mitsubishi's manual, section 13.5.4, and FANUC training
material describe the usual rule; no control is known to need the other.

These are FANUC's ranges with the **NAT** parameter (6004, bit 0) off, which is
how FANUC controls ship. If your control has NAT on, turn on **Signed angles** on the
machine page's **Machine** tab: `ASIN` then gives -90 to 90 (`ASIN[-0.5]` is -30)
and `ATAN[a]/[b]` -180 to 180 (`ATAN[-1]/[-1]` is -135). `ACOS` and `ATAN[a]` are
the same either way.

**Values KAIJU can't evaluate are never replaced with zero.** The macro is
left without a value and the reason is listed under Trace problems. Any later
read of it is marked as an assumption. Division by zero stops the trace, as the
control's alarm would. `BIN`, `BCD` and `ADP` are recognised but not evaluated
yet.

## What KAIJU checks

With the **Unmatched flow markers** alert enabled, KAIJU reports a missing
`ENDIF`, an `ELSE` or `ENDIF` without an earlier matching `IF`, and a second
`ELSE` in the same block.

KAIJU can inspect this syntax in any program; it does not claim that every
controller supports it. The target control's manual remains authoritative for
accepted macro syntax, options, and limits.
