# N Map

[Back to KAIJU Codex](README.md)

KAIJU N Map draws a program's N blocks and the jumps between them, so you can see
how a macro program loops and branches, and which parts ran.

Its counts come from KAIJU Trace's analysis of the program, not from a machine,
and opening it doesn't change the code.

## Quick start

1. Open a file recognized by VS Code as G-code.
2. Run **KAIJU N Map** from right-click **KAIJU Inspect** or the Command Palette.
3. Click a block or one of its jumps to go to that line. The block the caret is in
   is outlined. Point at a block to fade everything it isn't connected to.

The map updates when you edit the program.

## Reading the map

| What you see | Meaning |
| --- | --- |
| A block | From one N code to the next, with its comment, tool and lines. Its edge has the tool's colour. |
| `ran 12×` | How often its N line ran. If it's in a nested loop, point at the count to see how many that is each time. |
| `→ N400 always 3×` | A `GOTO`, its condition, and how often it was taken. |
| `⇄ O1000 call 2×` | An `M98` or `G65` call, and how often the subprogram ran. |
| `↻ WHILE #1 LT 5 5 passes` | A `WHILE` loop and how often its body ran. `↻ DO` is a loop without `WHILE`. |
| Grey arrow | The program ran straight on into the next block. |
| Blue arrow | A jump forward. |
| Orange arrow | A jump back, usually a loop. |
| Dashed arrow | A jump that wasn't taken in this run. |
| Faded, dashed block | It never ran. |
| `→ N350 doesn't exist` | The program has no such N code. |

A loop that repeats stays one block and one arrow, however many times it runs;
arrows taken more often are thicker. A computed jump such as `GOTO[#500*100]`
shows where it went in this run.

**Only what ran** hides the rest.

## What to keep in mind

- The map shows **one run**, with the macro values Trace has. *Never ran* doesn't
  mean a block can never run. Macros the program doesn't set are read as 0, and
  the map lists them.
- If Trace stops early, for example at its step limit, the map says where. Counts
  in that loop end in `+`, such as `250,000+`, and later blocks say *not reached*.
- In a program that numbers every line, N numbers that aren't jumped to,
  commented or a tool change are left out.
- The way back from a [subprogram](subprograms.md) isn't drawn, and a program in
  another file has no block. A `G65` call to a program KAIJU can't find says
  *skipped, not found*.
