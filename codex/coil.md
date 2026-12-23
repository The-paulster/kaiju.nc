# Coil

[Back to KAIJU Codex](README.md)

KAIJU Coil draws a circle, arc, helix or spiral, and writes the code for it. It
works on the line the caret is on, so it can also change an arc that is already
in the program.

Check the code before you run it, as you would your own.

## Quick start

1. Open Coil from its icon in the activity bar, right-click **KAIJU Edit**, or the
   Command Palette. Drag it into another sidebar if you prefer it there.
2. Put the caret on an arc to change it, or where a new shape should go.
3. Type values, or drag the circles in the drawing.
4. **Insert** or **Replace** writes the code. One Ctrl+Z takes it back.

Nothing is written until you click. The code it would write is shown below
the drawing; point at a line of it to see that move.

## Values

Every field takes a number, a macro or an expression: `30`, `#501`, `#501/2.`,
`[#501-#502]*.5`. The present value of a macro is shown beside it.

- Values in *italics* are worked out. Type in one to set it; Coil then lets go of
  another to make it fit, and says which.
- Click an arc value's name to set it or let go of it.
- The arrow keys change a number: a length by 1 mm or .05 inch. Hold **Shift** for bigger
  steps.
- **G2**/**G3** turns the other way, **Abs**/**Inc** changes how it is written, and the
  plane is chosen beside them. On a lathe, Inc writes `U` and `W`, and X is a
  diameter or radius as the machine is set up.

## Arcs

An arc is shown with the line before it and the straight line after it. Set any of:
the start and end angles, radius, sweep, end, centre, and the angle, length and end
of the line out.

| To get | Do |
| --- | --- |
| An arc tangent to the line before it | Switch on **Tangent with line 11** |
| A line out that is tangent to the arc | Switch on **Tangent with the arc** |
| A line out at 20° | Type `20` in **Line angle** |
| `R` instead of `I` and `J` | Tick **Write R** |
| A line out after a new arc | Click **Add a line out**, or use the line that is there |

Other shapes that fit the same values are drawn faintly; click one to use it. Only
the arc's and line's own words are written again: N numbers, feeds, M codes and
comments stay. A line that switches between `G90` and `G91` isn't taken as the line out.

Angles are measured anticlockwise from the first axis of the plane, as on the control:
0° is X+ and 90° is Y+ in X-Y.

### Macros in an arc

Words that depend on your macros are written as formulas, so the arc changes with
them. This is a radius of 10 with `#505` in **End angle**:

```gcode
G2 X[-20.-SIN[#505]*10.] Y[10.+COS[#505]*10.] I10. J0.
```

If a word can't be a formula, a note says which, and it is written as today's number.

In a loop, `G0 X#101` before the arc is followed too. If the line runs again from
somewhere fixed numbers don't fit, a note offers **Use Inc**.

## Circles, helixes and spirals

Give the hole or the path radius, and the tool. A helix takes its depth per turn,
the number of turns, or a ramp angle.

| Option | What it does |
| --- | --- |
| **Arc in and out** | Half circles from the centre to the wall and back |
| **Even turns** | All turns the same, none deeper than asked. Off, the last turn takes what is left. |
| **Flat pass** | A full circle at the bottom |
| **Feed at the wall** | The feed you type is the cutter's edge at the wall; the tool centre's feed is worked out |
| **Loop** | A macro of your own. The turns become a `WHILE` loop that counts with it, so macros in the depth can change how many turns there are. A spiral keeps today's number of passes. Blank writes each turn. |

Coil doesn't add macros of its own. It tells you if the Loop macro is used
elsewhere or isn't in your machine's usable macros.

The code goes in a block:

```gcode
(KAIJU HELIX CCW X0. Y0. D30. T12. TOP0. BOTTOM-10. PITCH2. F500.)
G0 X0. Y0.
G1 Z0. F500.
G3 X9. Y0. I4.5 J0. F300.
G3 Z-2. I-9. J0.
G3 Z-4. I-9. J0.
G3 Z-6. I-9. J0.
G3 Z-8. I-9. J0.
G3 Z-10. I-9. J0.
G3 I-9. J0.
G3 X0. Y0. I-4.5 J0.
G0 F500.
(KAIJU END)
```

The last line puts back the G code and feed the program had, so lines after it that go
without them do what they did. The plane and `G90`/`G91` are put back too.

Put the caret anywhere in it to change its values. If you edited the lines by hand,
Coil says they no longer match and leaves them until you click **Write it
again**. Keep the two comments if you want to come back to it.

## What to keep in mind

- The start is where the program leaves the tool. Where that isn't known, such as at the
  top of a program, Coil says so.
- The tool feeds straight down at the centre: to the top for a helix, to the depth for a
  circle or spiral. Add your own retract after it.
- Coil warns when the rapid to the centre is below the top, when the next line goes sideways
  from the bottom, when an arc after it no longer fits, and when `G68` or another turned
  coordinate system is on.
- It writes nothing inside a drilling cycle, after the end of the program, or over the
  next lines' G code. Circles, helixes and spirals are the path of the tool's centre, so
  they aren't written while `G41` or `G42` is on.
- A hole more than twice the tool's diameter leaves a core; a note says how big.
- A loop line shows the pass chosen in [Sense](sense.md).
- Coil doesn't write code for polar or cylindrical interpolation, polar coordinates (`G16`),
  absolute arc centres, or new shapes under inverse time feed.
