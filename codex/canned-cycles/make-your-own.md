# Make your own canned cycle

[Cycle list](README.md) | [KAIJU Codex](../README.md)

If your machine has a cycle KAIJU doesn't know, or yours moves differently, you can add it. Vision draws it and Chronoblade times it like any other. A cycle is two files with the same name:

| File | What it is |
| --- | --- |
| `peck_cycle_mine.kaiju-cycle.json` | The card: what the cycle is called, and what each word means |
| `peck_cycle_mine.nc` | The macro: the moves, in the same Macro B your control uses |

This page builds one from start to finish: a `G83` whose first peck is deeper than the rest.

![The first peck is I deep and every other peck is Q deep.](make-your-own.svg)

## 1. Write down what the machine does

Take the cycle's page in your control's manual and note two things: what each word means, and the moves in order. Here:

1. Rapid to R.
2. Feed down by I.
3. Rapid back up to R.
4. Rapid down to just above the last depth.
5. Feed down by Q. Repeat 3 to 5 until Z.
6. Rapid out.

The [pictures of every style](library/README.md) can help you find the cycle and its steps.

## 2. Copy the closest cycle

1. Run **KAIJU: Make Your Own Canned Cycle…**, or click **make your own** on the machine page's **Cycles** tab.
2. Pick the closest cycle and give yours a name. Names look like `peck_cycle_mine`: small letters, digits and underscores. For a cycle from a manual, end with the maker, as in `peck_cycle_fanuc`.
3. KAIJU copies both files and opens them.

## 3. Fill in the card

```json
{
  "format": "kaiju-cycle/1",
  "label": "Peck drilling, two sizes",
  "code": "G83",
  "runs": "hole",
  "words": {
    "Z": "depth of the hole",
    "R": "where drilling starts",
    "I": "first peck",
    "Q": "every other peck",
    "F": "feed"
  }
}
```

List every word the cycle reads, and no others. [All parts of the card](#the-card) are below.

## 4. Write the moves

Each word fills a variable, as in a `G65` macro call: `I` is `#4`, `Q` is `#17`, `R` is `#18` and `Z` is `#26`. KAIJU has already gone to X, Y and R before the macro starts, and goes to the `G98` or `G99` height after it, so the macro only makes the hole:

```text
O1 (PECK DRILLING, TWO SIZES)
(#18 START R, #26 DEPTH Z, #9 FEED F)
(#4 FIRST PECK I, #17 EVERY OTHER PECK Q)
IF[#4LE0]THEN #3000=1(NEEDS I)
IF[#17LE0]THEN #3000=2(NEEDS Q)
#31=#18-#4
WHILE[#31GT#26]DO1
G1 Z#31 F#9
G0 Z#18
G0 Z[#31+#29]
#31=#31-#17
END1
G1 Z#26 F#9
M99
```

`#31` is the depth of the next peck. `#29` is the machine's **G83 peck clearance**.

## 5. Give it your code

On the **Cycles** tab, type the code your machine uses next to your cycle's name. Two machines can use the same cycle with different codes.

## 6. Check it

Run it in a small program and open Vision:

```gcode
G21 G17 G90 G94
G0 X0. Y0. Z14.
G99 G83 X0. Y0. Z-24. R3. I12. Q7.5 F120.
X20.
G80
```

- Compare each move with the steps from your manual.
- Try `G98` and `G99`, a second hole, and a depth that isn't a whole number of pecks.
- Leave a word out. The cycle should refuse the block or do what your control does.

Every save is read again right away, so you can keep Vision open next to the macro and watch the moves change.

## 7. Send it in if it's a standard cycle

If the cycle is in your control maker's manual, everyone with that control has it. **Please send it, so it can be built into KAIJU for all of them:** [send a canned cycle](https://github.com/The-paulster/kaiju.nc/issues/new?template=cycle.yml). It needs:

- The control's maker and model
- Both files: the card and the macro
- The manual's name or number and the page, with the few lines that describe the moves

You need a GitHub account, and what you send is public, so take out anything you shouldn't share. If your shop or machine builder wrote the cycle, ask them first.

To share a cycle only with your shop, give people both files. They go in the shop folder (`.kaiju/machines` in the folder you have open), or in the machine's subprogram folder.

## The card

| Part | Meaning |
| --- | --- |
| `label` | The name on the Cycles tab |
| `code` | The code it usually has. The Cycles tab decides the real one. |
| `runs` | `hole`: at every position until `G80`. `once`: only in its own block, as hole patterns and pockets do. |
| `words` | Each letter the cycle reads, and what it means. A block with another letter, such as a `K` the card doesn't list, isn't simulated, and KAIJU says which letter it was. |
| `counts` | Optional. Letters that are whole numbers, such as `["K"]` for a number of holes, so Alert doesn't ask for a decimal point. |

## The macro

| A | B | C | D | E | F | H | I | J | K | M | Q | R | S | T | U | V | W | X | Y | Z |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #1 | #2 | #3 | #7 | #8 | #9 | #11 | #4 | #5 | #6 | #13 | #17 | #18 | #19 | #20 | #21 | #22 | #23 | #24 | #25 | #26 |

`L` is `#12` and `P` is `#16`. A word the block doesn't have is empty, so `IF[#4EQ#0]` tells whether `I` was given. KAIJU also fills:

| Variable | Value |
| --- | --- |
| `#27` | The height the tool started from |
| `#28` | The height `G98` or `G99` ends at (`hole` only) |
| `#29` | **G83 peck clearance** from the machine page |
| `#30` | **G73 chip-break retract** from the machine page |

**With `"runs": "hole"`** KAIJU does the parts every hole has. It goes to X and Y and down to R before the macro, and to the `G98` or `G99` height after it. `#18` and `#26` are always positions, and `#16` is a dwell in milliseconds.

**With `"runs": "once"`** the macro starts where the tool is (`#5001`, `#5002` and `#5003`), and the tool stays where the macro leaves it. If a drilling cycle is on, every `X Y` in the macro makes one of its holes. That is all a bolt circle needs.

To refuse a block, use an alarm: `IF[#17LE0]THEN #3000=1(NEEDS Q)`. KAIJU shows the message on the cycle's line.

## When something is wrong

KAIJU never draws a guess. If a card can't be read, a message says what to fix. If the macro stops, reads a variable it never set, or loops forever, the cycle's line gives the reason and the macro's line number, and its time counts as unknown.

Not possible yet: lathe cycles, `G91`, and cycles in the G18/G19 planes. Variables a macro changes don't reach your program.
