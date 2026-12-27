# C axis and mill-turn

[Back to KAIJU Codex](README.md)

A lathe program can turn, mill with a live tool, and mill with the C axis. KAIJU follows
the program from one to the next, so one lathe machine covers them all.

## The current mode

Once a program uses any of these, the mode is the first entry on the bottom bar. Vision
shows it in a move's tooltip, and in the playback readout.

| Mode | When |
| --- | --- |
| Turning | None of the below |
| Live tool | The live tool was started last, and the C axis isn't engaged |
| C-axis | The C axis is engaged (`M45`) |
| Polar | Polar interpolation is on (`G12.1`, `G112`) |
| Cylinder R20 | Cylindrical interpolation is on, with its radius |

A program that only turns shows no mode.

## Live tool

Set the codes that start and stop the live tool on the machine page's **Controls** tab.
The DMG MORI codes have `M13` and `M14`; the FANUC / ISO codes have none.

- While the live tool is on, `S` is its RPM, also after `G96`. Feed per revolution is per
  turn of the live tool. `G50 S` and the machine's maximum RPM limit only the main spindle.
- `M03` or `M04` goes back to the spindle.
- `M05` stops the live tool too, unless a live tool stop has a code of its own.

**Not yet checked in a manual:** `M13`/`M14`, `M05` and feed per revolution on DMG MORI lathes.

## Polar interpolation

`G12.1` (or `G112`) lets the face of the part be programmed as a flat X-Y shape, until
`G13.1` (or `G113`). The X and C axes move together to cut it.

| | Most lathes | Haas lathe |
| --- | --- | --- |
| Codes | `G12.1` and `G13.1`, or `G112` and `G113` | `G112` and `G113` |
| Second axis | `C` (a length here, not degrees) | `Y` |
| `X` | As the lathe has it, usually a diameter | A radius |

- KAIJU reads it Haas's way when the machine has Haas's lathe codes, such as the Haas lathe
  preset. With another lathe, a `Y` there isn't followed, and the move has a note.
- The reports and the hover keep showing `X` the way the lathe has it, so `X20.` after a Haas
  `G112` is shown as X40 on a diameter lathe.
- A compensated path (`G41`, `G42`) is drawn as programmed.
- The C angle where the mode is switched on is the shape's zero, so the shape is turned with it:

```gcode
G00 X60. C30.
G12.1
G01 X40. C-8. F100.
```

This cuts 30° round from C0. Give the same shape after `C0`, `C90`, `C180` and `C270` and it is
cut four times around the part. Inside the shape, the reports show its own `X` and `C`. The
manuals of FANUC, Mitsubishi (M700 and M800) and Mazak say this. Haas's text on
`G112` wasn't found, but a CAM system's program for a Haas needs it too: started at `C96.788`, its
contour matches the same part written for a Siemens control from C0.

**Source:** Haas lathe operator's manual (NGC, 2022), pages 223-224 and 362-364, and FANUC's
0i-F lathe manual (B-64604EN-1). KAIJU draws Haas's example `o51120` with its exact shape.
**Not yet checked on a machine.**

## Cylindrical interpolation

`G07.1 C20.` treats the surface of a 20 mm radius cylinder as if it were laid flat, until
`G07.1 C0`. `Z` is along it and `C`, in degrees, is around it.

```gcode
M45
G98 S2000 M13
G00 X40. Z5. C0
G18 W0 H0 (Z-C PLANE)
G07.1 C20.
G01 Z-10. F150.
C80.
G03 Z-25. C123. R15.
G01 C360.
G07.1 C0
M46
```

- **Lines** are straight on the flat surface, so a move in `Z` and `C` is a helix on the
  part.
- **Arcs** need `R`; `I`, `J` and `K` aren't allowed. Choose the plane just before
  `G07.1`:
  - After `G18`, `G03` turns from +Z towards +C.
  - After `G19`, `G03` turns from +C towards +Z.
- **`F`** is per minute along the surface. If the program was in feed per revolution, it
  needs a new `F`, and `G07.1 C0` brings back the old mode and feed.
- **`G07.1 C0`** also brings back the plane from before.
- **`C`** goes the way it's programmed: `C10.` after `C350.` goes 340° back.
- The radius is the one on the `G07.1` block. `X` doesn't change it.
- Corner rounding and chamfers (`,R` and `,C`) aren't drawn.
- A compensated path (`G41`, `G42`) is drawn as programmed, not where the tool's centre
  goes.

**How sure we are:** this is from Mitsubishi's M700V Series lathe programming manual,
section 6.9, and the arcs match the examples there. **Not yet checked on a machine**, or in
a FANUC manual. Not every lathe has `G07.1`. On FANUC, `G107` is the same code: KAIJU reads
both.

### On a Haas lathe

Haas's `G107` does the same job with other words:

```gcode
G20 G98
G00 X4.2 Z-3. C0
G107 Y0 C0 Q4. (4 INCH DIAMETER)
G01 X3.5 F40.
Y-1.
Z-4.5
G03 Z-5. Y-0.5 J0.5
G01 Y0
G00 X4.2
G107 (OFF)
```

- **`Q`** is the cylinder's diameter, or **`R`** its radius. One of them is needed.
- **`Y`** is the distance around the cylinder, from `C0`. KAIJU shows it as the angle `C`
  turns.
- **Arcs** are in `Y` and `Z`, with `R`, or `J` and `K`. No plane code is needed.
- **`G107`** on its own ends it. The feed mode stays as it was.

**Source:** Haas lathe operator's manual (NGC, 2022), pages 361-362. Its two examples, one
with `J` and `K` and one with `R`, come out as the same shape. **Not yet checked on a
machine.**

## Vision

When the program has cylindrical interpolation, **Plane** has **Unrolled cylinder**. It
shows the surface laid flat, with `Z` across and the distance around the cylinder upwards
from `C0`. Other moves aren't in it. The other planes show the same moves around the part.

The distance around is for each cylinder's own radius, so a cylinder with another radius
has a different scale.

See also [rotary and polar paths](vision.md#rotary-and-polar-paths) and
[C-axis behaviour](machine-mode.md#c-axis-behavior).
