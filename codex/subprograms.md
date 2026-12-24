# Subprograms and macro calls

[Back to KAIJU Codex](README.md)

KAIJU Trace follows `M98`, `G65` and `G66` calls: it runs the called program, comes back at
`M99` and carries on after the call. Vision, Chronoblade, Decomposition, N Map, Macro
Hunter and Alert all use that run.

KAIJU only reads the other files. It can't see programs stored in the control, so
keep copies beside the main program or in a [subprogram folder](#where-kaiju-looks).

## What can be called

| Call | What runs |
| --- | --- |
| `M98 P1000` | Program `O1000` |
| `M98 P1000 L3` | `O1000`, three times |
| `M98 H21` | From `N21` in the same program, to `M99` |
| `M98 P1000 H21` | From `N21` in `O1000` |
| `M98 Q21` | As `H21` |
| `M97 P21` | From `N21` in the same program, if the machine has `M97` |
| `M99` | Goes back to the block after the call |
| `M99 P50` | Goes back to `N50` in the calling program |

- **`L`** is how many times to run it. Without `L` it runs once; `L0` doesn't run it.
- **Numbers** can be macros, such as `M98 P#100`. Leading zeros don't matter.
- **The rest of the block** runs before the call: `X100. M98 P1000` moves first.
- **Macros are shared** with the subprogram, `#1`–`#33` included.
- Calls can be nested ten deep. Your control may allow fewer.
- In the main program, `M99` ends the run instead of starting it over, and
  `M99 P50` jumps to `N50`.
- `M30` or `M02` ends everything, also inside a subprogram.

**How sure we are:** `P`, `H`, `L`, `M99 P` and the order within a block are from
Mitsubishi's 700/70 Series programming manual, section 13.3.1. **Not yet checked
in a manual:** `Q` and the older FANUC long numbers below. Check the form your
control uses.

## Macro calls: G65

`G65 P9010 X10. Z-2.` runs `O9010` and gives it arguments. `L` repeats it, with the
same arguments each time.

- The macro program has **its own `#1`–`#33`**. The caller gets its own back after
  `M99`. Other macros are shared.
- An argument you leave out is **empty**, so `IF [#24 EQ #0]` is true for a missing
  `X` but false for `X0`. `X#24` with an empty `#24` is ignored. A [machine setting](#machine-settings) can change this.
- Everything after `G65` is an argument, including `T`, `M`, `S` and `F`. Codes before
  it, such as `G91 G65 P9010`, run first.

| Argument | Macro | Argument | Macro | Argument | Macro |
| --- | --- | --- | --- | --- | --- |
| `A` | `#1` | `I` | `#4` | `T` | `#20` |
| `B` | `#2` | `J` | `#5` | `U` | `#21` |
| `C` | `#3` | `K` | `#6` | `V` | `#22` |
| `D` | `#7` | `M` | `#13` | `W` | `#23` |
| `E` | `#8` | `Q` | `#17` | `X` | `#24` |
| `F` | `#9` | `R` | `#18` | `Y` | `#25` |
| `H` | `#11` | `S` | `#19` | `Z` | `#26` |

More `I`, `J` and `K` words carry on from `#7`: the second `I` is `#7`, `J` `#8`, `K`
`#9`, and so on to `#33`. If two arguments set the same macro, the last one counts.

**If the program can't be found**, KAIJU skips the call with a warning and goes on,
because macro programs are often stored in the control (probing cycles, for
example). Put a copy beside your program, or in the
[subprogram folder](#where-kaiju-looks), to have it followed.

**How sure we are:** the arguments, local macros and empty values are from
Mitsubishi's 700/70 Series programming manual, sections 13.5.2 to 13.5.5. **Not yet
checked in a manual:** that each `L` pass starts with the same arguments. An
argument without a decimal point is read as written; some controls scale it.

## Modal macro calls: G66 and G67

`G66 P9010 R-10. Z-30.` runs `O9010` **after each block that moves an axis**, until
`G67`. The arguments are the same letters as `G65`.

- The `G66` block itself doesn't move or call anything.
- A block without a move, such as `M8`, `F100.` or `G4 X1.`, calls nothing.
- The arguments are set **once, at the `G66`**. If the macro program changes its
  `#1`–`#33`, the next call starts with what it left.
- **A `G66` inside another:** moves in the main program call the newer macro, and each
  move in the newer macro calls the older one. `G67` ends the newest.
- **`G66.1`** calls the program for every block instead. The block's words are the
  arguments, so it doesn't move; only its G codes take effect.
- If the program can't be found, KAIJU warns and draws the moves without it.

**How sure we are:** when the program runs, the order inside another `G66`, and `G66.1`
are from Mitsubishi's 700/70 Series programming manual, sections 13.5.1 and 13.5.2.
**Not yet checked in a manual:** that the local macros carry on between calls, and
how `L` affects them.

## System variables

Macro programs often save the modes and position they're called with. KAIJU
works these out from the program so far:

| Variable | What it reads |
| --- | --- |
| `#4001` | Motion: `G0`–`G3` |
| `#4002` | Mill: plane. Lathe: `G96`/`G97` |
| `#4003` | `G90`/`G91` |
| `#4005` | Feed per minute or per revolution |
| `#4006` | `G20`/`G21`, once the program has one |
| `#4007` | `G40`–`G42` |
| `#4008`, `#4009`, `#4010` | Mill: tool length, drilling cycle, `G98`/`G99` |
| `#4012`, `#4014` | Work offset, `G54`–`G59` |
| `#4107`, `#4109`, `#4111`, `#4113`, `#4114`, `#4119`, `#4120` | The last `D`, `F`, `H`, `M`, `N`, `S` and `T` |
| `#5001`–`#5003` | Last programmed X, Y, Z in the work offset (lathe: `#5001` X, `#5002` Z) |
| `#5041`–`#5043` | The same; KAIJU applies no tool compensation |
| `#5061`–`#5063` | Where the last `G31` stopped, if its comment [says where](#saying-where-the-probe-touches) |
| `#5221`–`#5323` | Work offsets, which a program can [also set](#work-offsets-as-macros) |

Each reads what was in effect **before** its block. So `#10=#4003`, `G91`, … `G#10`
goes back to the caller's `G90` or `G91`.

**Any other `#4001`–`#4999` or `#5001`–`#5199`** (machine positions, tool
offsets) is read as **empty** and marked as assumed, so `X#5021` is ignored
instead of moving to X0. So is a position KAIJU can't work out: before the first move
(or after only `G91` steps), after `G54.1`, after `G28`/`G53` with no work offsets
entered, after a `G30` to a position the machine page doesn't have, or where a probe touched. To
try a value for one, add a header comment such as `(#5021 [@12.500])`.

**How sure we are:** the numbers are from Mitsubishi's 700/70 Series programming manual,
section 13.5.6. Work offsets are `#4012` there and `#4014` on FANUC; KAIJU reads both
the same. **Not yet checked in a manual:** the lathe column, and `#5041`, which
includes the tool length on some controls.

### Work offsets as macros

`#5221=-20.` sets the X of `G54`, as `G10 L2 P1 X-20.` does, and `#5221` reads it back:

| Offset | X | Y | Z |
| --- | --- | --- | --- |
| External, added to every work offset | `#5201` | `#5202` | `#5203` |
| `G54` | `#5221` | `#5222` | `#5223` |
| `G55` | `#5241` | `#5242` | `#5243` |
| `G56` | `#5261` | `#5262` | `#5263` |
| `G57` | `#5281` | `#5282` | `#5283` |
| `G58` | `#5301` | `#5302` | `#5303` |
| `G59` | `#5321` | `#5322` | `#5323` |

On a lathe, X and Z come first: `#5221` is X and `#5222` is Z.

- **Setting one** doesn't move the tool. The moves after it use the new origin, and Vision
  lists the write in **Motion table**.
- **Reading one** gives what the program set, with a macro or `G10`, or what you
  [entered for the machine or program](machine-mode.md). Otherwise it's empty and marked
  as assumed. So is an entered 0, which is also what isn't filled in; setting it to 0
  in the program counts.
- `G52` and `G92` (`G50` on lathes) shift the work offsets without changing what these read.
- A value KAIJU can't work out isn't applied: Vision warns, and the offset is unknown from there.
- KAIJU follows X, Y and Z. A fourth axis keeps its value but isn't applied.

**How sure we are:** the numbers, the external offset and both directions are from
Mitsubishi's 700/70 Series programming manual, section 13.5.6. **Not yet checked in a
manual:** the lathe order, what an empty value does, whether the control uses a new
offset at once or from the next `G54`, and the `#5201` row on other controls (on some
Haas machines it is the `G52` shift).

## Where KAIJU looks

1. **The same file.** A program runs from its `O` number to the next one, so one
   file can hold several. Each has its own N numbers. A call in another file looks in
   that file first, then in the main program.
2. **The same folder.** A file named for the program, such as `O1000.nc` or
   `1000.nc`, is tried first. If it says another `O` number, KAIJU looks for a file
   that says `O1000`: every open file, and the first 64 KB of up to 300 others.

3. **The subprogram folder**, if the machine page has one, searched the same way. A
   relative path starts at the workspace folder. Each machine has its own, and
   shared machine files leave it out.

**Ctrl+Click** a call (Cmd+Click on macOS) to open what it calls, see
[Sense](sense.md#calls).

Subfolders aren't searched. A file you have open is read as it is in the editor,
also before you save it. If the subprogram folder can't be read, the message says so.

## Probing

KAIJU can't touch a part, so it skips a probing cycle that's in the control. To
have it followed, write a **stand-in**: a macro with the same number that moves
the same way and sets the results to what you expect.

```gcode
O9810 (STAND-IN: PROTECTED MOVE)
G1 X#24 Y#25 Z#26 F3000.
M99
```

```gcode
O9811 (STAND-IN: Z SURFACE)
G31 Z[#26-5.] F100. (TOUCH [@#26])
#137=#5063 (MEASURED Z)
G0 Z50.
M99
```

```gcode
O9814 (STAND-IN: BORE)
#135=#5001 (X CENTRE)
#136=#5002 (Y CENTRE)
#138=#7 (SIZE)
M99
```

- Put stand-ins in a **subprogram folder**, away from the programs you send to the
  machine. Loaded into the control, a stand-in could replace the real cycle.
- Which macros a cycle sets differs between probes. **The numbers above are only an
  example**: take them from your probe's manual.
- To try a part that's out of size, change the number in the stand-in, or add to the
  touch: `(TOUCH [@#26+0.1])`.

**`G31`** (skip move) is a feed move for its own block: the mode after it is what it
was before.

### Saying where the probe touches

End a comment in the `G31` block with the position, as `[@value]` or `{value}`. KAIJU
stops the move there, and `#5061` and up read it:

| Block | What KAIJU does |
| --- | --- |
| `G31 Z-10. F100. (TOUCH [@-3.2])` | Stops at Z-3.2. `#5063` is -3.2 |
| `G31 Z-10. F100. ({-3.2})` | The same |
| `G31 Z[#26-5.] F100. (TOUCH [@#26])` | A macro, or a sum such as `[@#26+0.1]` |
| `G31 X80. Y40. F100. (TOUCH [@X20.])` | With two axes, the letter says which. Stops on the line, where X is 20 |
| `G31 Z-10. F100. (TOUCH [@-99.])` | **A miss**: not on the move, so it goes to its end, and `#5063` is -10 |
| `G31 Z-10. F100.` | Goes to its end. `#5063` is empty and marked as assumed |

- The value is the position in the work offset, also in `G91`. On a lathe in diameter,
  `X` is a diameter.
- An axis the `G31` doesn't command keeps its skip position from before.
- To the control it's only a comment, so the same program can run with the real probe.
  Check that your control accepts `[`, `@` or `{` in comments.
- `#5061`–`#5063` are X, Y and Z (lathe: `#5061` X, `#5062` Z).
- To try one value in the whole program instead, add a header comment such as
  `(#5061 [@12.500])`. A touch in a `G31` block comes first.

**How sure we are:** from Mitsubishi's 700/70 Series programming manual: `G31` is a
straight feed move, only lasts its block and goes to its end without a skip signal
(section 15.2); `#5061` and up then read the end, and an axis not commanded keeps its
position (section 13.5.6). Haas also says they read the end. The Mitsubishi manual
says `F` in a `G31` block isn't kept for later moves; KAIJU keeps it, as for `G1`.
**Not yet checked in a FANUC manual.**

## When an M98 can't be followed

If the program or N number doesn't exist, **Trace stops there** and Alert shows a
*Blocked call* error on the call. Vision and Chronoblade fall back to the program
as written. A call that's never reached isn't an error.

## Machine settings

On the machine page's **Machine** tab:

| Setting | What it does |
| --- | --- |
| **Subprogram numbers** | `M98 P31000` runs `O31000`, or on a FANUC `O1000` three times: the last four digits are the program, the ones before them the count. It only matters for a `P` of five digits or more. With an `L`, `L` is the count and `P` is only the program. The FANUC presets are set the FANUC way. |
| **Empty macros** | Whether an empty macro is [the same as 0](conditionals.md#macro-math-kaiju-evaluates). Normally it isn't. |
| **Signed angles** | Whether `ASIN` and `ATAN[a]/[b]` give [negative angles](conditionals.md#macro-math-kaiju-evaluates) (FANUC NAT). Off by default. |
| **ROUND in a position** | Whether `X[ROUND[12.3456]]` is [X12.346 or X12](conditionals.md#round-in-a-position). FANUC and Haas give X12.346, the default. |
| **M97** | `M97 P21` calls `N21` in the same program. On in the Haas presets, off elsewhere. |
| **Subprogram folder** | Where to look for a program that isn't in the [file or its folder](#where-kaiju-looks). |

The calls' own codes, normally `M98`, `G65`, `G66`, `G66.1` and `G67`, are the
**Subprogram call**, **Macro call** and **Modal macro call** rows on the **Controls**
tab.

## How it looks

- **Vision** marks where the path enters (▼) and leaves (▲) a subprogram. A move
  from another file has its file and line (`O2000.nc:4`) in the table, labels and
  tooltips, and clicking it opens it. **Macro** also lists what those files use.
- **Chronoblade** times every pass, with the tool the subprogram is called with, and
  names lines of other files the same way.
- **N Map** shows each call (`⇄`) and how often it ran, a `G66` at its own line. A program or N block in
  the same file has its own block and arrow; one in another file doesn't.
- **Decomposition** writes the calls out flat. Its notes name the file and line they are about.
- **Alert** reports a problem in another file on the line that called it, with the file
  and line it is in.

In **As written** reports, calls aren't followed and their time is unknown.

## Not supported yet

- G or M codes set up to call a macro
- Calls by name: `M98 <POCKET>` stops Trace, `G65 <POCKET>` is skipped
- `G54.1` offsets as macros: `#7001` and up
- FANUC's other numbers for the same offsets: `#2500` and up
- `M198`, `G22`/`G23`, `M99 L`, and calls with `I`/`J`/`K` rotation
