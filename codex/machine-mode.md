# Your machine

[Back to KAIJU Codex](README.md)

KAIJU checks, draws and times every program as **the current machine**. Its
name is always in the bottom bar, on the right:

| Bottom bar | Meaning |
| --- | --- |
| `Lathe 3 · Lathe Ø` | You're on *Lathe 3*, a lathe programmed in diameter. Click to switch machines. |
| `Generic · Auto (Mill)` | No machine chosen yet: KAIJU works out mill or lathe from each program. |
| `⚠ Lathe 3 · Lathe Ø · mill program?` | This program looks like it's for the other machine type. Switch if it is. |
| `Safety example · Lathe Ø · example` | This KAIJU example brings its own machine, used only while it's open. Your current machine is unchanged and still used for your other programs. |
| `KAIJU: machine unavailable` (red) | The machine's settings can't be used; click to repair them. |

Hover over it for the full identity card: name, type, control, the preset it
came from, its source, its default work offsets and toolsetter offset, plus
links to switch, edit or export.

A machine combines its settings with its **G-code bindings**: which G and M
words switch on each function KAIJU understands. Choosing a machine never
rewrites the NC program.

## Choose or add a machine

Click the machine in the bottom bar (or run **KAIJU: Select Machine**):

- **Your machines**: pick one to make it current. If the open program looks like
  the other machine type, machines of the matching type are listed first.
- **Shop machines**: machine files shared in your workspace (see below).
- **Add a machine from a preset…**: start from a popular machine, give it your
  own name ("Lathe 3"), then adjust anything that differs.
- **Import**, **Paste**, **Export** and **Copy** share machines (see below).
- **Edit machines…** opens the machine page.

Presets cover FANUC, Haas NGC and Hurco (ISNC mode) mills, and these lathes: FANUC
(G-code systems A, B and C), Haas NGC, Mitsubishi M800/M80 (G-code lists 2 and 3), Mazak
EIA/ISO, Syntec (code types A, B and C), Centroid, Mach4, Fagor 8055 T and DN Solutions
Lynx. Each preset names its control, its sources, and how sure we are
(*Read*, *Seen*, *Identified*, *Inferred*). Always check a preset against your
machine; a preset never contains work offsets.

## Set up a machine

1. Add a machine from a preset, or choose **New** on the machine page.
2. In **Machine**, check the machine type, startup modes, spindle limits,
   C-axis behaviour, how it reads [ROUND and G53](#round-and-g53), formatting
   defaults, what a `;` in the middle of a line
   means (see below), and how [subprograms](subprograms.md) are called.
3. In **Timing**, enter rapid rates, tool-change timings and custom M-code times.
   Set **Rapid rate units** to mm/min or in/min if your machine's rates are
   fixed: KAIJU then converts them for `G20` (inch) and `G21` (metric)
   programs. The default, *program units per minute*, reads them in whatever
   units the program uses, except a rate over 5000, which can only be mm/min.
   Feed rates never need converting. See [Inch programs](#inch-programs).
4. In **Offsets**, enter the default work offsets (G54–G59, measured from G53)
   and the **toolsetter offset**: where your common touch-off point sits.
5. In **Controls** and **Cycles**, check the codes your control uses: type a
   code into a row, or leave it empty if the machine doesn't have it. In
   **Cycles**, also set the G83 peck clearance, the G73 chip-break retract and, on a
   lathe, the thread pull-out of `G92`.
6. In **Safety**, configure the [machine safety alerts](safety.md) you want.
7. Choose **Use this machine**.

| Action | Result |
| --- | --- |
| **Save machines** | Stores your machines. Programs read the updated settings straight away. |
| **Use this machine** | Saves pending edits and makes this the current machine for every program. |

Programs can still use their own work offsets: Vision's **Offsets** panel saves
them for one program, and writes in the program are followed, with `G10 L2` or
[as macros](subprograms.md#work-offsets-as-macros).

## Inch programs

A machine's numbers are in the units of the program. A `G20` program on a machine you set
up in millimetres works without setting anything:

- A rapid rate over 5000 is read as mm/min: no machine moves 5000 inches a minute.
- If the rates are metric and any position is over 150, all the machine's positions are
  converted: work offsets, toolsetter offset, `G30` positions, the position after a code and
  the tool change Z limits. With only smaller positions KAIJU can't tell, and reads them as inches.
- The standard `G83` clearance and `G73` retract stay 1 mm and 0.5 mm.

Offsets you enter in Vision for one program are in that program's units. `G21` programs, and
programs without `G20` or `G21`, use every number as it is.

If a program changes between `G20` and `G21` after its first position, KAIJU doesn't convert what
came before. Alert puts a warning on the change, and the moves after it say so.

## Sharing machines

Every machine travels as one `*.kaiju-machine.json` file, so the same file works
everywhere:

| Way to share | Who it's for | How |
| --- | --- | --- |
| **Export / Import** | Another person, another shop, a backup | **Export the current machine** saves the file; **Import a machine** shows what's inside before adding it. |
| **Shop folder** | Everyone in a shop | Put machine files in `.kaiju/machines` in the shared workspace or repository. They appear under **Shop machines**; a newer revision updates the copy you use. Export a changed machine over its file to make a newer revision. |
| **Settings Sync** | You, on your other computers | Your machines are VS Code settings, so Settings Sync carries them. |
| **Copy / Paste** | Forums, chat, issue reports | **Copy the current machine as text**, then **Paste a machine** on the other end. |

When exporting or copying, KAIJU asks whether to include the work offsets and
toolsetter offset: include them for the same physical machine, leave them out
when sharing a machine model. Updating your machine from a file without offsets keeps
yours. Machine files never contain user names or file
paths. Importing never switches your current machine; you choose when.

If you keep each machine's programs in their own folder, a VS Code folder
setting (`kaijuNC.machineProfiles.defaultProfile`) gives each folder its own
current machine.

**If KAIJU doesn't know something your machine does**, or gets it wrong, please
[tell us what you need it to do](https://github.com/The-paulster/kaiju.nc/issues/new?template=machine.yml).
The control's model, a short sample program and the manual's section help most. Issues are
public, so take out anything you shouldn't share.

## G-code bindings

The machine page's **Controls** and **Cycles** tabs hold the machine's G-code
bindings, laid out like a game's key bindings. Each row names a KAIJU function;
type the controller word that switches it on, for example `G98` for lathe feed
per minute, or `G50 S` for a maximum spindle speed clamp that reads an S value (KAIJU adds the `S` if you leave it out). The FANUC /
ISO default sits beside each row, and **Name** is what the bottom bar and Sense hovers
call the code on this machine, in place of both the short name on the bar and the full one in hovers (empty keeps the name in grey). A changed row is marked and can be reset, and
an empty row means the machine doesn't have that function. Typing a code that
another row already uses moves it there, and a notice offers to undo. The first
time you change a code on a machine that uses the built-in **FANUC / ISO** or
**DMG MORI** table, the machine gets its own copy; the built-ins never change. Mill and Lathe
bindings are independent: FANUC / ISO uses `G94/G95` for mill feed and `G98/G99`
for lathe feed; mill `G98/G99` instead select canned-cycle return behavior.

C-axis mode rows accept M words. Both built-in lathe profiles use `M45/M46`
for engagement/disengagement. Polar interpolation has separate on/off bindings.
These are KAIJU's profile defaults; verify the bindings against your machine.

The **Programmable data input (offsets)** row in FANUC / ISO and DMG MORI recognizes
`G10 L2 P1` through `G10 L2 P6` as writes to G54 through G59. Under that row on the
**Controls** tab, **Write rule** chooses whether a write replaces the offset or
adds to it, and **P to work frame** says which P value writes which frame
(`P1=G54, P2=G55, …`). Changing either gives the machine its own copy of the
bindings, like any other code. FANUC / ISO and DMG MORI Mill use G90 to replace and G91 to
add. DMG MORI Lathe uses X/Z to replace and U/W to add.

A machine's codes are part of the machine: they're saved with it, copied when you
duplicate it, and travel with it in a machine file. **Built-in codes** on the
Machine tab chooses the set they start from.

In **Cycles**, a machine set to work out mill or lathe per program has separate
Mill and Lathe lists; a mill or a lathe shows its own.
The common command is a reference; the actual binding controls interpretation.
FANUC / ISO pre-binds the FANUC milling and lathe entries. The cycles your machine has a
code for are at the top of the list, and the other makers' cycles are below. See
[Canned cycles](canned-cycles/README.md) for support and individual cycle behavior.

If none of them moves like yours, [make your own](canned-cycles/make-your-own.md): a small macro, and a card
that says what its words mean.

Besides motion, planes and work offsets, the tables bind a few more functions:

| Function | FANUC / ISO default | What KAIJU does |
| --- | --- | --- |
| Reference position return | `G28` | Rapid via the intermediate point to machine zero (G53 zero) |
| 2nd, 3rd or 4th reference position return | `G30` | Rapid via the intermediate point to a [reference position of the machine](#reference-positions) |
| Machine coordinate system selection | `G53` | One move in machine coordinates. Without its own `G0` or `G1`, it's a rapid, or on some controls it uses [the one that is on](#round-and-g53). Inside a drilling cycle it's drawn as a move without a hole, with a warning: what a control does there isn't known |
| Return from reference position | `G29` | Rapid to the last `G28`/`G30` intermediate point, then to its own position |
| Reference position return check | `G27` | Rapid to its position. KAIJU doesn't check that it's the reference position |
| Skip function (probing) | `G31` | A feed move for its own block, drawn to its end or to the [touch in its comment](subprograms.md#saying-where-the-probe-touches) |
| Thread cutting | `G33` on mills, `G32` on lathes | A straight feed move. `F` is the lead, per revolution in any feed mode, along the axis that moves furthest |
| Inverse time feed | `G93` | The block takes 60/F seconds, however long the move. Each feed move needs its own `F` |
| Local coordinate system setting | `G52` | Shifts every work frame; `G52 X0.` cancels |
| Coordinate system setting | `G92` on mills, `G50` on lathes | Makes the current position [read as the programmed value](#setting-the-position) |
| Coordinate rotation, scaling, mirror, polar coordinates | `G68`/`G69`, `G51`/`G50`, `G51.1`/`G50.1`, `G16`/`G15` (mill only) | Applied: [moves are drawn where they really go](#rotation-scaling-and-mirror-image) |
| Tilted working plane | `G68.2`, `G68.4`, off with `G69`; `G53.1` and `G53.6` turn the tool to it (mill only) | Applied. The machine's turn is drawn once its [rotary axes](#rotary-axes-on-a-mill) are set |
| Subprogram, macro and modal macro calls | `M98`, `G65`, `G66`, `G66.1` | [Followed in Trace](subprograms.md); in As written reports, marked and timed as unknown |
| Units | `G20`/`G21` | Sets the unit of `G96 S` and of rapid rates in mm/min or in/min |
| Cutter radius or tool nose radius compensation | `G40`, `G41`, `G42`, and `G46` (automatic) on lathes | Later moves are drawn as programmed and say so. LinuxCNC's `G41.1`/`G42.1` have rows of their own, unbound |
| Tool length, tool centre point | `G43`, `G44`, `G43.1`, `G43.2`, `G43.4`, `G43.5`, `G49` | Shown on the bottom bar. The path drawn is the programmed one. `G43.4` and `G43.5` hold the tip on the part while [rotary axes](#rotary-axes-on-a-mill) turn |
| Additional work coordinate systems | `G54.1`, `G154` | Shown on the bottom bar. KAIJU doesn't know where they are: moves are drawn in the last of `G54`–`G59` and say so, and the travel into, out of and between them has no time |
| Path modes | `G61`, `G61.1`, `G62`, `G63`, `G64` | Shown on the bottom bar |
| Spindle and coolant | `M03`, `M04`, `M05`, `M19`, `M07`, `M08`, `M09` | Shown on the bottom bar |
| Cylindrical interpolation | `G7.1` (lathe only) | [Moves on the surface of a cylinder](mill-turn.md#cylindrical-interpolation) until `G7.1 C0`. [Haas's `G107`](mill-turn.md#on-a-haas-lathe) has other words |
| Live tool CW, CCW, stop | `M13`/`M14` on DMG MORI lathes, otherwise unbound | [`S` is the live tool's RPM](mill-turn.md#live-tool) while it's on |
| Absolute / incremental arc centres | unbound (`G90.1`/`G91.1` on controls that have them) | Under absolute, `I`/`J`/`K` name the arc centre itself rather than its offset from the start (mills only) |

Lathe tables leave the transforms unbound: on FANUC lathes `G50` is the maximum
spindle speed clamp and coordinate system setting, and `G92` is the threading cycle (G-code system A). Those
two functions are the only ones that can have the same code; in G-code systems B and
C, type `G92` and `G92 S`. An unbound code is treated as not on this machine.

## Reference positions

`G30 P2`, `P3` and `P4` go to positions set by parameters on the control. `G30`
without `P` is `P2`. Enter them in machine coordinates on the machine page: **Offsets**
→ **Reference positions (G30)**.

Leave an axis empty if you don't know it. KAIJU then doesn't draw that move, and the
axis is unknown until the program moves it again: the moves in between aren't drawn or
timed, and say why.

`G28`, `G29` and `G30` move only the axes in their block. On a lathe, `U`, `V` and `W` count
for X, Y and Z, and `C` and `H` for the C axis: `G28 H0` turns C to machine zero. `G28` with
no axis moves nothing, except on a Haas mill, where it sends every axis home. KAIJU
has no `G30` position for C, so that block says the next C move is drawn from where C was.

**How sure we are:** from Mitsubishi's programming manuals: 700/70 Series (machining
centre) and M700V/M70V (lathe), sections 14.7 to 14.9. **Not yet checked in a manual:**
that the intermediate point moves with the work offset, that an incremental `G29` is
measured from it, and `C` and `H` in `G28`. `G28` is taken as machine zero, which a control's parameter can change.

## ROUND and G53

Two things in a program mean different things on different controls. Each has its own row
on the **Machine** tab:

| Row | In the program | FANUC, Haas (default) | Mitsubishi, LinuxCNC |
| --- | --- | --- | --- |
| **ROUND in a position** | `X[ROUND[#1]]`, with 12.3456 in `#1` | X12.346 | X12. See [the examples](conditionals.md#round-in-a-position) |
| **G53 without G0 or G1** | `G53 Z0.` after a `G1` | Always moves at rapid | Uses the `G0` or `G1` that is on, so here it moves at the cutting feed |

A `G0` or `G1` on the `G53` line itself always counts, so `G0 G53 Z0.` is safe on every
control.

On a Mitsubishi, the machine builder can also make every `G53` a rapid (parameter 1253,
bit 5). If yours is set up that way, choose **Always moves at rapid**.

**How sure we are:** the Mitsubishi `G53` rule is from the M800/M80 Series programming
manuals (section 20.3 of the machining center one). A `G53` after a `G2` or `G3` is drawn
as a straight cut there. FANUC's `G53` being a rapid is from articles about FANUC controls.
Haas's manual doesn't say, so KAIJU treats Haas like FANUC. **Not yet checked on a machine.**

## Rotation, scaling and mirror image

On a mill, moves under `G68`, `G51`, `G51.1` and `G16` are drawn, measured and timed where the
tool really goes. Arcs, corners and drilling cycles follow. A `Q` depth isn't scaled.

**Scaling steps (G51)** on the **Machine** tab says what `P2000` means:

| Choice | Twice the size is |
| --- | --- |
| 0.00001 | `P200000` |
| 0.001 | `P2000` |
| The factor itself (Haas) | `P2` |

A `P`, `I`, `J` or `K` with a decimal point is always the factor itself. Until you choose, KAIJU
reads steps of 0.00001 and says so on the move and in Alert.

- A second `G68` takes the place of the first. In `G91` its `R` is added, with a note: some
  controls need a setting for this.
- `G51` without `P` or `I J K` uses a value set on the control, so it isn't applied.
- `G52` or `G28` through a point while one of these is on gets a note, because many controls don't
  allow it. `G91 G28 Z0.` is fine.

## Rotary axes on a mill

**Rotary axes (mill)** on the **Machine** tab describes up to two axes: the letter, whether the table
or the head turns, the direction it turns in, and a point it turns around in machine coordinates
(G53). Axis 1 is the one nearest the part on a table, or nearest the tool on a head.

With them, Vision keeps the part still and draws the tool going around it. An orange line shows
which way the tool points. Without them, `A`, `B` and `C` aren't drawn, and `G53.1` can't be
worked out.

- A turning head moves the tip by the tool's length. KAIJU knows it from `G10 L10 P1 R` in the
  program and the `H` that is on. Without it, moves are drawn at their programmed position and say so.
- When `G53.1` can turn two ways that are equally near, KAIJU takes one and names the other. The
  control may take the other. On the part the tool points the same way.
- KAIJU has no work offsets for `A`, `B` and `C`: 0 is the machine's own.
- Rapid rates for the rotary axes give turns in `G0` a time.

These rules follow FANUC's. KAIJU doesn't check for collisions, so run a new five-axis program on
the machine the way you always do.

## Setting the position

`G50 X200. Z150.` on a lathe, or `G92` on a mill, makes the tool's current position read
X200 Z150. All of `G54` to `G59` move with it, and the tool stays where it is. On a
lathe, `G50 U2.` adds 2 to the X it reads, and `G50 C0` makes the C axis read 0 where it
is.

| Block | On a lathe |
| --- | --- |
| `G50 S2000` | Maximum spindle speed clamp |
| `G50 X200. Z150.` | Coordinate system setting |
| `G50 X200. Z150. S2000` | Both |

If KAIJU doesn't know where the tool is yet, as at the start of a program, the position
is set but no work offset moves.

**If each tool has its own `G50`:** older programs do this to allow for tool lengths,
which KAIJU doesn't know. Each tool's path is then drawn shifted by the difference.

**How sure we are:** from Mitsubishi's M700V/M70V lathe programming manual, sections 10.3
and 14.6, where `G50` sets both and all six work offsets shift. **Not yet checked in a
manual:** `U`, `V`, `W`, `C` and `H`, and one block that does both.

## A semicolon in the middle of a line

Controls disagree on `;`. On FANUC and Haas it **ends the block**, so text
after it on the same line is a second block. On LinuxCNC and Mach it **starts a
comment**. Set it per machine in **Machine** → *A ; in the middle of a line*;
the default is FANUC's.

- **Comment:** everything after the `;` is ignored, so `G1 X10. ; go to X50`
  stays at X10.
- **End of block:** KAIJU still reads one block per line, so the words after
  the `;` are treated as part of this block. Alert adds a note asking you to put
  the second block on its own line. A `;` at the end of a block is fine.

## Lathe arcs

On a lathe, `X` can be a diameter, but an arc's centre offset `I` is always a
radius value, as on FANUC lathes: from `X20.`, `G2 X40. Z-10. I10. K0` is a
10 mm radius arc. `R` is a radius too.

## C-axis behavior

Coordinate wrapping and travel direction are separate settings. Wrapped
coordinates reduce the retained angle after a move; continuous coordinates
retain signed multi-turn values. Absolute C travel can use the programmed
signed change, shortest equivalent route, or positive/negative equivalent route.
For example, C350 to C10 travels -340 degrees with direct travel and +20 degrees
with shortest travel. The first C of a program travels from C0; with continuous coordinates
it's taken as written. H and G91 C preserve explicit signed sweeps. Polar
interpolation uses its own coordinate interpretation, and in
[cylindrical interpolation](mill-turn.md#cylindrical-interpolation) C isn't wrapped and
goes the way it's programmed.

The optional disengagement reset sets interpreted C to zero at the G-code
profile's mode-off word. It changes retained position without adding tool travel.
Rotary feed interpretation chooses how C, and A, B and C on a mill, contribute to feed length:
the default combines one linear unit per degree with linear travel by vector length;
alternatives use a configured scale, physical swept distance, or linear-only
travel. Pure C moves have unknown time with linear-only feed interpretation.

## Timing and offsets

The active machine profile supplies all Chronoblade timing settings: base rapid
rate, axis rapid rates, tool-change time, extra-station time, and custom M-code
durations. The report shows its base timing values read-only; **Edit** opens
that machine's **Timing** tab. To compare another machine, apply its regular
machine profile. `M05` and `M5` identify the same event. There are no separate
Chronoblade timing presets or report-specific timing overrides.

Optional X/Y/Z rapid rates use physical axis units/minute; C rapid uses
degrees/minute. Blank linear rates use the base rate, while blank C leaves
rotary rapid timing unknown. Configured axis rates use the longest moving-axis
travel/rate time. **G0 path** is straight, or a **dogleg** in which each axis
moves at its own rapid rate until it arrives; Vision then draws the bends.
Estimates do not include acceleration. Turret station count and indexing direction determine the indexing
route; extra-station time is charged for steps beyond an adjacent move.

The **Offsets** tab defines G54-G59 X/Y/Z/C origins relative to G53 machine zero.
Linear values use machine units and the profile's X convention; C uses degrees.
Unspecified values are zero. Vision's **Apply** saves shared program offsets
that take priority over machine defaults. **Reset to defaults** clears that
program override. Merely changing a work frame does not create travel.

Use **Shared work reference shift** in **Offsets** when all tools are touched
off to the same reference. Enter the difference between the expected machine
position of work zero and the position given by the work offset alone, for
each affected axis. If work Z0 is at machine Z+100 and G54 lists Z−220,
enter +320 for Z. The shift contributes to G54–G59 in Vision and timing
estimates. G53 uses machine coordinates.

## Missing bindings and profile problems

**Unbound G-code Alerts** is off by default. Enable it in **KAIJU Quick Toggles**
or `kaijuNC.alerts.unboundGCodes.enabled` to mark literal G words absent from
the active Mill/Lathe table. It skips comments and macro/expression G values.
A warning reports missing KAIJU profile coverage, not controller validity.
See [Alerts](alerts.md).

If geometry or timing is unexpected, first check the status indicator, machine
type, active Mill/Lathe bindings, startup modes, and preceding modal commands.
If a machine names codes that no longer exist (such as a custom G-code profile
from an older KAIJU), it shows as unavailable and isn't analysed. Choose its
**Built-in codes** on the Machine tab, then enter any codes your machine changes.

Bindings connect supported KAIJU functions to controller words. They do not add
new controller algorithms or establish that a controller accepts a program.

## Work coordinate systems

Mill bindings and Lathe bindings include **Work coordinate system 1** through
**Work coordinate system 6** (**WCS 1**–**WCS 6** on the bottom bar), with G54-G59 defaults. Copy a profile to change
or clear these bindings. The selector word can change; the associated offset
values still belong to their G54-G59 slots in Machine Profiles and Vision.

## Unavailable profiles

If a selected machine or controller is missing or invalid, KAIJU shows **Profile
unavailable** instead of silently using Generic Machine or FANUC. Click the
status indicator or Open Profiles in the report to repair the selection. Motion
and timing results resume after repair. An unrelated invalid machine does not
change your valid selected machine.

Both profile editors show **Saved in: User / Workspace / Workspace Folder** and
preserve that scope. If another settings layer overrides a save, the editor
reports the conflict.

Vision's Offsets panel identifies machine defaults, saved program overrides, or
an unapplied preview. Profile refreshes retain preview edits; Apply saves them,
and Reset to machine defaults discards them.
