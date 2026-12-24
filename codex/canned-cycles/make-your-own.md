# Make your own canned cycle

[Cycle list](README.md) | [KAIJU Codex](../README.md)

If your machine has a cycle KAIJU doesn't know, or yours moves differently, you can add it. Vision draws it and Chronoblade times it like any other. A cycle is two files with the same name:

| File | What it is |
| --- | --- |
| `peck_cycle_mine.kaiju-cycle.json` | The card: what the cycle is called, and what each word means |
| `peck_cycle_mine.nc` | The macro: the moves, in the same Macro B your control uses |

This page builds one from start to finish: a `G83` whose first peck is deeper than the rest. Lathe cycles work the same way, with [a few parts of their own](#on-a-lathe).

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
| `mode` | `mill` or `lathe`. Without it the cycle is for a mill. |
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

## On a lathe

A lathe card has `"mode": "lathe"`. This one parts a bar off, and slows down near the center:

```json
{
  "format": "kaiju-cycle/1",
  "label": "Parting off, slow near the center",
  "code": "G175",
  "mode": "lathe",
  "runs": "once",
  "words": {
    "X": "where the cut ends",
    "D": "diameter where the slow feed starts",
    "E": "slow feed",
    "F": "feed"
  },
  "ends": "start"
}
```

```text
O1 (PARTING OFF, SLOW NEAR THE CENTER)
(#24 END X, #7 SLOW FROM THIS DIAMETER D)
(#9 FEED F, #8 SLOW FEED E)
IF[#24EQ#0]THEN #3000=1(NEEDS X)
IF[#8LE0]THEN #3000=2(NEEDS E)
G1 X#7 F#9
G1 X#24 F#8
M99
```

```gcode
G21 G18 G99
G97 S800 M3
G0 X42. Z-30.
G175 X-1. D15. E0.04 F0.1
G0 X100. Z100.
M30
```

These parts of the card are only for a lathe:

| Part | Meaning |
| --- | --- |
| `runs` | `hole`: at every position until `G80`. `pass`: again at every position until a motion code, as `G90` and `G92` do on a FANUC lathe. `once`: only in its own block. |
| `along` | `"X"` for a hole into the side. Without it a hole goes along Z, into the face. |
| `ends` | `"start"`: the tool goes back to where the cycle started. |
| `firstLine` | For a cycle written on two lines, the first one's `words`, as in `"firstLine": {"words": {"R": "back off after a peck"}}`. |
| `smallestStep` | Letters that count in 0.001 mm without a decimal point, such as `["P", "Q"]`. |
| `seconds` | Letters that are a wait in seconds, such as `["P"]`. Without it, `P` in a hole cycle is in milliseconds. The macro always gets milliseconds. |
| `fromStart` | `["R"]` when R is a distance from where the tool is, not a place. |
| `ignoresSign` | `["R"]` when that distance is always toward the hole, whatever its sign. |
| `everyBlock` | Letters that aren't kept for the next hole, such as `["Q"]`. |
| `repeats` | The letter that is a number of holes, such as `"K"`, or `["K", "L"]` when either is. |
| `keepsFeed` | `true` when `F` is only for a part of the cycle. The feed from before it is in `#136`, and comes back after the cycle. `#9` is empty when the line has no `F`. |
| `startsSpindle` | `true` when the control starts the spindle for the cycle, as in rigid tapping, so Alert doesn't ask for `M3`. |
| `shape` | For a cycle that cuts to a shape between line `P` and line `Q`. `"rough"`: those lines aren't run again after the cycle. `"finish"`: they are lines a roughing cycle already used. |

`U` and `W` needn't be on the card when they are X and Z as distances: the macro always gets places in `#24` and `#26`. The macro starts where the tool is, `#5001` in X and `#5002` in Z, and also has:

| Variable | Value |
| --- | --- |
| `#116`, `#117`, `#118`, `#121`, `#123` | The first line's P, Q, R, U and W. Every letter is 100 and its place in the alphabet. |
| `#130` | 2 when X is a diameter, 1 when it's a radius |
| `#131`, `#132` | How early a thread pulls out, in leads, and its angle: **Thread pull-out** on the machine page |
| `#133` | **Smallest thread cut** from the machine page, 0 for none |
| `#134`, `#135` | For a cycle with a `shape`: 1 or -1, the side of the shape the tool is on in X and in Z. For a control that takes stock without a sign: `#134*ABS[#21]`. |
| `#136` | With `keepsFeed`, the feed from before the cycle |

In the macro of a cycle with a `shape`, `G71 D R U W F` cuts it in layers along Z (`D` is the depth of one, `R` how far the tool pulls away), `G72` does the same along X, and `G70 U W F` follows the shape once. `U` and `W` are the stock to leave. Three more words change how the layers go:

| Word | Meaning |
| --- | --- |
| `K` | `K0`: pull away at 45 degrees after a layer. `K1`: follow the shape up instead, so hollows are cleared too. `K2`: pull away at 45 degrees and leave hollows for the pass along the shape. Without `K`, the shape decides as on a FANUC: `K1` when its first line has both X and Z. |
| `I` | `I1` in `G71` and `I2` in `G72`, and the same in the `G70` after it: begin above the shape's first point, level with its last one, not where the tool is. |
| `J` | `J1`, with `K1`: pull away along the cut, not across it. |

## When something is wrong

KAIJU never draws a guess. If a card can't be read, a message says what to fix. If the macro stops, reads a variable it never set, or loops forever, the cycle's line gives the reason and the macro's line number, and its time counts as unknown.

Not possible yet: on a mill, cycles in the G18/G19 planes, and `G91` with a `"once"` cycle; on a lathe, cycles in polar or cylindrical interpolation. Variables a macro changes don't reach your program.
