# Subprograms and macro calls

[Back to KAIJU Codex](README.md)

KAIJU Trace follows `M98` and `G65` calls: it runs the called program, comes back at
`M99` and carries on after the call. Vision, Chronoblade, Decomposition, N Map, Macro
Hunter and Alert all use that run.

KAIJU only reads the other files. It can't see programs stored in the control, so
keep copies beside the main program.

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
example). Put a copy beside your program to have it followed.

**How sure we are:** the arguments, local macros and empty values are from
Mitsubishi's 700/70 Series programming manual, sections 13.5.2 to 13.5.5. **Not yet
checked in a manual:** that each `L` pass starts with the same arguments. An
argument without a decimal point is read as written; some controls scale it.

## Where KAIJU looks

1. **The same file.** A program runs from its `O` number to the next one, so one
   file can hold several. Each has its own N numbers.
2. **The same folder.** A file named for the program, such as `O1000.nc` or
   `1000.nc`, is tried first. If it says another `O` number, KAIJU looks for a file
   that says `O1000`: every open file, and the first 64 KB of up to 300 others.

Subfolders aren't searched. A file you have open is read as it is in the editor,
also before you save it.

## When an M98 can't be followed

If the program or N number doesn't exist, **Trace stops there** and Alert shows a
*Blocked call* error on the call. Vision and Chronoblade fall back to the program
as written. A call that's never reached isn't an error.

## Machine settings

On the machine page's **Machine** tab:

| Setting | What it does |
| --- | --- |
| **Subprogram numbers** | `M98 P31000` runs `O31000`, or on older FANUC controls `O1000` three times. It only matters for a `P` of five digits or more. With an `L`, `L` is the count. |
| **Empty macros** | Whether an empty macro is [the same as 0](conditionals.md#macro-math-kaiju-evaluates). Normally it isn't. |
| **M97** | `M97 P21` calls `N21` in the same program. On in the Haas presets, off elsewhere. |

The calls' own codes, normally `M98` and `G65`, are the **Subprogram call** and
**Macro call** rows on the **Controls** tab.

## How it looks

- **Vision** marks where the path enters (▼) and leaves (▲) a subprogram. A move
  from another file has its file and line in the table, and clicking it opens it.
- **Chronoblade** times every pass, with the tool the subprogram is called with.
- **N Map** shows each call (`⇄`) and how often it ran. A program or N block in
  the same file has its own block and arrow; one in another file doesn't.
- **Decomposition** writes the calls out flat.
- **Alert** reports a problem in another file on the line that called it.

In **As written** reports, calls aren't followed and their time is unknown.

## Not supported yet

- Modal macro calls (`G66`, `G66.1`, `G67`), and G or M codes set up to call a macro
- Calls by name: `M98 <POCKET>` stops Trace, `G65 <POCKET>` is skipped
- System variables such as `#4003` or `#5041`: read as zero and marked as assumed
- `M198`, `G22`/`G23`, `M99 L`, and calls with `I`/`J`/`K` rotation
