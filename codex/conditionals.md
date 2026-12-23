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
selected executable lines supply the resulting macro values and motion. A `;` at
the end of these lines only ends the block.

## Inline branches

An action, also a `GOTO`, can follow `THEN`, with an optional alternative after `ELSE`:

```gcode
IF [#100 EQ 1] THEN #101=500 ELSE #101=400

IF [#100 EQ 1] THEN G00 X500. ELSE G00 X400.
```

`ELSE` has to be on the same line here. On a line of its own it belongs to a block, which starts
with nothing after `THEN` and ends with `ENDIF`.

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

A loop that waits for the control's clock, such as a warm-up's `WHILE [#3001 LT 60000] DO1` or
`IF [#3001 LT 60000] GOTO 10`, runs once and the program goes on. KAIJU says so, and Chronoblade's
total reads **Known time**, because the rest of the wait isn't in it.

`DO1` without `WHILE` starts a loop that repeats until a `GOTO`, an alarm or the end of
the program leaves it, as on FANUC.

**When a condition can't be evaluated** (it divides by zero, uses a function
KAIJU doesn't evaluate, or has a typo), KAIJU treats it as false and lists the
reason under Trace problems, so a silently wrong branch never goes unnoticed.

## Macro math KAIJU evaluates

Assignments, conditions and bracketed addresses use FANUC Custom Macro B
arithmetic. Functions and brackets come first, then `*`, `/`, `AND` and `MOD`,
then `+`, `-`, `OR` and `XOR`. `MOD` rounds both numbers to whole ones first, as FANUC's manual
says, so `7.6 MOD 3` is 2. In plain arithmetic `AND`, `OR` and `XOR` work
bit by bit on whole numbers.

| Function | Result |
| --- | --- |
| `SIN`, `COS`, `TAN` | Angles in degrees |
| `ASIN` | Degrees, 270 to 90 going through 0, so `ASIN[-0.5]` is 330. The argument must be between -1 and 1 |
| `ACOS` | Degrees, 0 to 180. The argument must be between -1 and 1 |
| `ATAN[a]/[b]` or `ATAN[a,b]` | The angle of the point (b, a), 0 to 360, so `ATAN[1]/[-1]` is 135. `ATAN[0]/[0]` is an error, as on the control |
| `ATAN[a]` | Degrees, -90 to 90 |
| `SQRT`, `ABS`, `LN`, `EXP`, `POW[a,b]` | As named; `SQRT` and `LN` need a valid argument. `SQRT` reads up to a millionth below zero, left by adding steps such as 0.1, as zero |
| `SQR`, `RND`, `ATN` | Short names for `SQRT`, `ROUND` and `ATAN` |
| `FIX` | Drops the fraction: `FIX[1.7]` is 1, `FIX[-1.2]` is -1 |
| `FUP` | Rounds away from zero: `FUP[1.2]` is 2, `FUP[-1.2]` is -2 |
| `ROUND` | Nearest whole number, halves away from zero: `ROUND[-1.5]` is -2. [In a position](#round-in-a-position) it depends on the control |

### ROUND in a position

Controls agree on `#2=ROUND[#1]`: a whole number. They don't agree on `ROUND` right inside
a position, such as `X[ROUND[#1]]`. With `#1=12.3456`:

| Control | `X[ROUND[#1]]` |
| --- | --- |
| FANUC, Haas | X12.346, the smallest input step: 0.001 mm or degree, 0.0001 inch |
| Mitsubishi, LinuxCNC | X12, a whole number |

Set **ROUND in a position** on the [machine page](machine-mode.md#round-and-g53) (**Machine**
tab). The FANUC and Haas answer is the default. To get the same position on every control, do the
rounding in macro maths first: `#2=ROUND[#1*1000]/1000`, then `X#2`.

The FANUC rule covers lengths and angles: X, Y, Z, U, V, W, I, J, K, R, Q, A, B, C, and H
on a lathe. In `F`, `S` and other words, and in the arguments of `G65`, KAIJU gives a whole
number on every machine: the manuals we have don't say what a control does there.

**How sure we are:** Haas's mill operator's manual (2022, page 278) states its rule, and a
book on FANUC macros states the same for FANUC. LinuxCNC's documentation gives a whole
number. Mitsubishi's M800/M80 manuals show only whole numbers but don't mention `ROUND`
inside a word. **Not yet checked on a machine.**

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
