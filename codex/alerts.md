# Alerts

[Back to KAIJU Codex](README.md)

KAIJU Alert marks suspicious G-code directly in the editor. The examples below
show code that triggers each check and a version that avoids that check. The
arc examples assume **Mill** mode and the **FANUC / ISO** profile.

Alerts are review signals. Some conventions depend on the controller or shop,
so individual checks can be adjusted in KAIJU settings. A clear example is not
a guarantee that the program is safe to run.

## Quick start

**Unbound G-code Alerts** is off by default. When enabled, it warns when a literal G code is absent from the selected
G-code profile's active Mill/Lathe bindings. For example, `G123 X10.` is marked
when G123 has no binding. The warning describes profile coverage, not controller
validity. Comments and macro/expression G values are skipped. Turn this check
off or on through right-click [**KAIJU Quick Toggles**](quick-toggles.md) **> Unbound G-code Alerts**,
or `kaijuNC.alerts.unboundGCodes.enabled` in Settings.

In Vision, Chronoblade and Sense, a move whose block has such a code says so with or without this
check: its other words are drawn as a plain move.

Open [Diagnostics and Orphan Killer](../examples/02-diagnostics-and-orphan-killer.nc)
as a G-code document. Its deliberately flawed blocks show Alert diagnostics
in the editor; hovering a marked range shows the finding. Each case below
compares a flagged block with a version that avoids that specific check.

## Feed rate on a rapid block

`G00 X20.00 F1.00` shows a yellow caution under `F1.00`:
"Feed rate on a rapid block. Check whether a feed move was intended."
If a feed move was intended, use `G01 X20.00 F1.00`. If rapid was intended,
review whether the F value belongs on that block.

This check is on by default and recognizes G0/G00, including lowercase and
compact code. It follows the active profile's rapid binding, ignores comments
and angle-bracket text, and includes macro/expression F values. It checks only
explicit rapid commands on the same block, not inherited rapid mode. Turn it
off with `kaijuNC.alerts.rapidFeed.enabled` in Settings if setting feed on rapid
blocks is intentional.

## Feed move before any feed rate

```gcode
G00 X0. Y0. Z2.
G01 Z-1.
```

`G01` gets a yellow caution: "Feed move before any feed rate is set." No
block that runs before it gives an `F` word, so the control has no feed for the move (a
FANUC control alarms), and Chronoblade can't time it. Only the first such move
is marked. Canned cycles count as feed moves, and `F0` gets its own message.
Under `G93` (inverse time) an `F` is for its own block only, so a feed move without one
is marked, and so is the first feed move after `G93` that has no new `F`.

The check follows the program as it runs: jumps, loops, the `IF` branch taken,
subprogram calls and the end at `M30`. Lines that don't run aren't checked.

An `F` that KAIJU can't work out, such as `F#1` set by a calling program,
counts as a feed. A subprogram that ends in `M99` without `M30` is skipped,
since the caller sets its feed. Turn the check off with
`kaijuNC.alerts.missingFeed.enabled`.

## Feed per revolution with the spindle stopped

```gcode
M05
G99 G01 Z-20. F0.2
```

`G01` gets a yellow caution: "Feed per revolution with the lathe main spindle stopped:
the axis won't move until it turns." There are no revolutions to feed by, so the axis just
waits, often without an alarm. Start the spindle first, or use feed per minute (`G98` on
most lathes) for a move meant for a stopped spindle, such as a bar pull.

Threads (`G32`, `G76`, `G92`) are checked in any feed mode, and `G95` on a mill as well.
The first such move after each stop is marked. A program that never starts the spindle is
marked too, but not a subprogram that ends in `M99`: its caller can have started it.

These aren't marked:

- rapids, probing (`G31`), and a move with the `M05` on its own block;
- a program that never gives `G99` or your machine's code for it;
- cuts with the live tool running, and cycles that start the spindle themselves;
- moves after a code KAIJU doesn't know with an `S` beside it, such as `M203 S1000`. It may
  start a sub-spindle.

Turn the check off with `kaijuNC.alerts.stoppedFeed.enabled`. To be warned about every
cut with the spindle stopped, also in feed per minute, use the
[Safety tab](safety.md#spindle-stopped-on-a-cutting-move).

## Machine safety

Alert checks tool change Z, cutting feed, spindle RPM, and spindle state using
the current machine profile. [Safety alerts](safety.md) explains how to set
the limits, enable individual checks, and pause them from Quick Toggles.

## Address used twice in one block

`G01 X10. X20. F100.` shows a yellow caution under `X20.`: "X appears twice in
this block (X10. and X20.)". KAIJU uses the last one; many controls stop with an
alarm instead. Axis, arc, feed and spindle letters are checked
(X Y Z U V W A B C I J K R F S). G and M codes can repeat (`G0 G90 G54`,
`M3 M8`), macro-call argument lists are skipped, and text after `;` is a new
block. The two branches of a one-line `IF [...] THEN ... ELSE ...` are checked apart. Turn it
off with `kaijuNC.alerts.duplicateAddresses.enabled`.

## Corner rounding and chamfer (`,R` and `,C`)

`G01 X10. ,R2. F100.` rounds the corner between this move and the next one
with a 2 mm radius; `,C2.` cuts a chamfer starting 2 mm before the corner and
ending 2 mm after it. Vision draws the corner, and Chronoblade times it at this
block's feed, as its own row. `,R` works between straight moves and arcs, `,C`
between straight moves. On a lathe the sizes are radius values.

An information note gives the reason when a corner isn't applied, and the sharp
corner is drawn instead. The next block must be a `G01`, `G02` or `G03` move in
the same plane and work offset, and both moves must be long enough. Chamfers
next to an arc aren't applied yet. On a mill, corners need the comma.

On a lathe, `G01 X40. C-1.` and `G01 Z-20. R2.` are the same corners without the comma,
as some FANUC and Mitsubishi lathes are set up to read them. The sign makes no difference
to the drawing. `C` turns the C axis instead:

- in C-axis mode (`M45` on most of KAIJU's lathes: check the machine page's **Controls** tab),
  with a live tool, and in polar or cylindrical interpolation;
- after the program has turned C, until C-axis mode goes off or `G96` comes on;
- in a rapid, beside two moving axes, or with a number bigger than the move is long.

A chamfer as `I` or `K`, and a line by its angle (`G01 Z-30. A170.`), aren't followed.
Vision and Chronoblade say so on the move.

## Two blocks on one line

On a machine where `;` ends a block (FANUC and Haas, the default),
`G01 X10. F100. ; Y5.` is two blocks. KAIJU reads one block per line, so it
treats `Y5.` as part of the first block and adds an information note on it.
Put the second block on its own line. On a machine where `;` starts a comment
(LinuxCNC), the text is a comment and gets no note. See *Your machine*.

## Macro expressions and aliases

### Orphan alerts

A macro used without an assignment, an Alias declaration or a header default
such as `(#100 [@3.000])` gets
one yellow caution at its first use. The hover notes that a calling program or
the controller may supply it and explains how to turn the caution off. The
check looks for declarations and assignments across the whole document.

Right-click **KAIJU Quick Toggles > Orphan alerts: On/Off** to change this file
only. The choice is remembered in this workspace and produces no popup.
Set `kaijuNC.alerts.orphanAlerts.enabled` to false in Settings to change the
default for files without an override; explicit file choices take precedence.
The check shares Orphan Killer's ignored-macro ranges (default `1001-`).

### Macros this machine can't use

List the macros your programs can use on the machine page's **Machine** tab, under
**Usable macros**:

```text
1-33, 100-199, 500-999, 1001-
```

Any other macro gets a yellow caution at its first use: "#250 isn't in the usable
macros of Lathe 3: 1-33, 100-199, 500-999, 1001-. It is used on 2 other lines."

- Setting a macro and reading it both count. A name counts as its number.
- Separate numbers and ranges with commas. `1001-` is 1001 and up.
- System variables such as `#5221` are checked too, so list the ones you use.
- `#[#1]` is checked as the program runs, on lines that run and where KAIJU knows `#1`.
- `#0` and text in comments aren't checked, and neither are subprograms in other files
  until you open them.

Which macros a control has depends on its options, so take the list from the
machine's own manual. KAIJU doesn't fill it in, and with no list nothing is checked.
Turn the caution off with `kaijuNC.alerts.usableMacros.enabled`.

### Unbalanced brackets and parentheses

Every `[` and `(` needs its own closer on the same line, and every `]` and `)`
its own opener. Extra closers such as `(ROUGH))` and `X[#100]]` are flagged, as
are missing ones such as `((ROUGH)` and `X[#100 + [#101]`. Brackets inside a
comment are not checked.

> **Bad — flagged**
>
> ```gcode
> #100 = 1.
> #101 = 2.
> G01 X[#100 + #101 F200.
> ```
>
> **Good — bracket closed**
>
> ```gcode
> #100 = 1.
> #101 = 2.
> G01 X[#100 + #101] F200.
> ```

### Address word inside an expression

The `F` address belongs before the brackets, not inside the calculation. Text printed
with `DPRNT[...]` or `BPRNT[...]` isn't checked.

> **Bad — flagged**
>
> ```gcode
> #121 = 200.
> G01 U4.000 [F#121 * 0.600]
> ```
>
> **Good — address outside the expression**
>
> ```gcode
> #121 = 200.
> G01 U4.000 F[#121 * 0.600]
> ```

### Mixed KAIJU Alias mode

Once `#140` is associated with `#finish_allowance`, consistent use of one form
in the program body avoids mixed Alias mode.

> **Bad — numeric and named forms mixed**
>
> ```gcode
> #140 = 0.20 (FINISH ALLOWANCE)
> G01 X#140 F200.
> G01 X#finish_allowance
> ```
>
> **Good — numeric form throughout**
>
> ```gcode
> #140 = 0.20 (FINISH ALLOWANCE)
> G01 X#140 F200.
> G01 X#140
> ```

### Undefined KAIJU Alias name

A named alias requires a definition before the first executable G or M block.
The numeric macro remains available without an alias definition.

> **Bad — no matching definition**
>
> ```gcode
> G01 X#finish_allowance F200.
> ```
>
> **Good — alias defined in the header**
>
> ```gcode
> #140 = 0.20 (FINISH ALLOWANCE)
> G01 X#finish_allowance F200.
> ```

## Labels and control flow

### GOTO without a matching N label

> **Bad — target N200 is missing**
>
> ```gcode
> GOTO200
> N100 G01 X10. F200.
> ```
>
> **Good — target exists**
>
> ```gcode
> GOTO200
> N200 G01 X10. F200.
> ```

A `GOTO` taken to a missing N number stops Trace, so Vision and Chronoblade fall
back to the program as written. Computed targets such as `GOTO[#1*100]` are
checked when Trace reaches them. If the target depends on a macro the program
doesn't set, KAIJU uses 0 and shows a warning instead of an error.

In a file with several programs, each `O` number has its own N numbers, so a
`GOTO` can't reach into another program and they can repeat N numbers.

A block that starts with `/`, such as `/N200 G01 X10.`, is a target too. With block
delete on it isn't, and Alert says so if Trace reaches the `GOTO`. Between `G10 L50` or
`G10 L52` and `G11`, N is a parameter number: it isn't a target, and the two checks
below skip it.

### Blocked call

An `M98` whose program or N number can't be found stops Trace in the same way. A
call that is never reached isn't flagged. [Subprograms](subprograms.md) says where
KAIJU looks for a program.

### Skipped macro call

A `G65` whose program can't be found is skipped, and the program goes on. The
warning is on the first call of each missing program. Anything that macro moves
or sets is missing from Vision and Chronoblade. Turn it off with
`kaijuNC.alerts.notSimulated.enabled`.

### Duplicate N sequence number

> **Bad — N100 appears twice**
>
> ```gcode
> N100 G00 X0.
> N100 G01 X10. F200.
> ```
>
> **Good — distinct labels**
>
> ```gcode
> N100 G00 X0.
> N110 G01 X10. F200.
> ```

### Out-of-order N sequence number

> **Bad — N100 follows N200**
>
> ```gcode
> N200 G00 X0.
> N100 G01 X10. F200.
> ```
>
> **Good — numbers increase**
>
> ```gcode
> N100 G00 X0.
> N200 G01 X10. F200.
> ```

### Unmatched control-flow marker

`WHILE DO1` needs `END1`, and so does a `DO1` without `WHILE`. Loops can't overlap: when
`DO2` starts inside `DO1`, `END2` must come before `END1`. Alert also checks unmatched structured
`IF` / `ELSE` / `ENDIF` markers.
Optional-block prefixes such as `/IF ... THEN`, `/ELSE`, and `/ENDIF` are
recognized, including numbered prefixes `/1` through `/9`. Trace inspects
these blocks without simulating the controller's block-delete switches.

> **Bad — loop has no END1**
>
> ```gcode
> #100 = 0
> WHILE [#100 LT 2] DO1
>     #100 = #100 + 1
> ```
>
> **Good — loop is closed**
>
> ```gcode
> #100 = 0
> WHILE [#100 LT 2] DO1
>     #100 = #100 + 1
> END1
> ```

> **Bad — structured IF has no ENDIF**
>
> ```gcode
> #100 = 1
> IF [#100 EQ 1] THEN
>     G01 X10. F200.
> ```
>
> **Good — structured IF is closed**
>
> ```gcode
> #100 = 1
> IF [#100 EQ 1] THEN
>     G01 X10. F200.
> ENDIF
> ```

## Program text and formatting

### Nested or separate parenthesis comments

Alert expects one parenthesis-comment pair per line. Square brackets support
a subcomment inside that pair.

> **Bad — two comment pairs on one line**
>
> ```gcode
> G01 X10. (ROUGH) (PASS)
> ```
>
> **Good — one comment pair**
>
> ```gcode
> G01 X10. (ROUGH PASS)
> ```

> **Bad — nested parentheses**
>
> ```gcode
> G01 X10. (ROUGH (FIRST PASS))
> ```
>
> **Good — square-bracket subcomment**
>
> ```gcode
> G01 X10. (ROUGH [FIRST PASS])
> ```

### Non-ASCII text

The first comment uses an en dash, which some controls may not read.

> **Bad — non-ASCII dash**
>
> ```gcode
> G01 X1. (ROUGHING – PASS)
> ```
>
> **Good — ASCII hyphen**
>
> ```gcode
> G01 X1. (ROUGHING - PASS)
> ```

### Adjacent math operators

> **Bad — `+-` together**
>
> ```gcode
> #100 = 2 + -1
> ```
>
> **Good — single operator**
>
> ```gcode
> #100 = 2 + 1
> ```

### Suspicious motion values without decimal points

Whether a decimal point is required depends on the controller and shop style.
Packed words such as `G0X100Y20` are checked too. A zero (`X0`) isn't flagged: it's the
same with or without a point.
Words that are whole numbers by design aren't flagged: cycle repeats (`K3`) on mills and
lathes, the passes of a lathe `G73 … R3`, a whole-number `R` in the first `G76` block, the `A` of a
one-block `G76`, and `J` on a tapping cycle.

> **Bad — flagged by the decimal-point check**
>
> ```gcode
> G01 X100 Z-20 F5
> ```
>
> **Good — explicit decimal points**
>
> ```gcode
> G01 X100. Z-20. F5.
> ```

## Arc geometry

Arc checks use the active machine mode and G-code profile, and follow the
program as it runs, so a line that never runs isn't checked. These examples use
Mill mode in the `G17` X-Y plane.

An arc whose start or end is set by a macro KAIJU can't work out, such as `X#24`
from a calling program, isn't flagged for its size. Nor is one under `G16` polar
coordinates, where Y is an angle.

### R radius too small for the endpoints

The endpoints are 20 mm apart. `R5.` permits only a 10 mm diameter; `R15.`
permits a 30 mm diameter.

> **Bad — impossible R arc**
>
> ```gcode
> G21 G17 G90
> G00 X0. Y0.
> G02 X20. Y0. R5. F200.
> ```
>
> **Good — radius can reach the endpoint**
>
> ```gcode
> G21 G17 G90
> G00 X0. Y0.
> G02 X20. Y0. R15. F200.
> ```

### Centre offsets do not meet the endpoint

The bad arc starts 5 mm from its specified centre but ends more than 11 mm
from that centre. With `I5. J0.`, both distances are 5 mm.

> **Bad — start and end radii differ**
>
> ```gcode
> G21 G17 G90
> G00 X0. Y0.
> G02 X10. Y0. I0. J5. F200.
> ```
>
> **Good — equal start and end radii**
>
> ```gcode
> G21 G17 G90
> G00 X0. Y0.
> G02 X10. Y0. I5. J0. F200.
> ```

### Arc lines that continue a G02 or G03

`G02` and `G03` are modal: after a `G02` block, every following block with axis
words is also a clockwise arc until another motion code. A `G02` on a line of its
own moves nothing: the next line is the arc. A block with only its
centre, such as `I-10. J0.`, is the full circle again. Those continuation
lines are checked too, and the whole block is underlined.

> **Bad — the second line is still a G02, and R4. can't reach**
>
> ```gcode
> G21 G17 G90
> G00 X0. Y0.
> G02 X10. Y0. R5. F200.
> X20. Y0. R4.
> ```

### R and I/J/K in the same block

An arc that gives both `R` and centre offsets is flagged. Controls disagree on
which one wins: many use `R`, some refuse the block. Write one or the other.
Vision draws the I/J/K centre and says so.
