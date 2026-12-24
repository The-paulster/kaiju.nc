# Canned cycles - NUM

[Cycle list](../../README.md) | [KAIJU Codex](../../../README.md)

**Common associated command:** `G31`, `G33`, `G63` to `G66`, `G81` to `G89`  
**Machine mode:** Lathe  
**KAIJU support:** Not supported

**Source:** NUM Flexium programming manual, M00018EN-03, p. 210-250. [All manuals](../../library/manuals.md)

## The cycles

| Code | What it does | Pictures |
| --- | --- | --- |
| `G31` | Chasing a thread in a hole | [Thread with a single-point tool](../../library/threads/threadChasing.md) |
| `G33` | Threading in passes | [Threading in passes](../../library/threading/threadingPasses.md), [Infeed straight in](../../library/threading/infeedStraight.md), [Infeed along one side, shrinking passes](../../library/threading/infeedOneSide.md), [Infeed along one side, equal passes](../../library/threading/infeedOneSideEven.md), [Threading in passes, taper](../../library/threading/threadingTaperPasses.md), [Thread on the face (scroll)](../../library/threading/faceThreading.md), [Thread with several starts](../../library/threading/threadMultiStart.md) |
| `G63` | Roughing with hollows | [Roughing along Z, with hollows](../../library/turning/roughingPockets.md) |
| `G64` | Roughing to a shape | [Roughing along Z](../../library/turning/roughingAlongZ.md), [Roughing along X](../../library/turning/roughingAlongX.md) |
| `G65` | Roughing a groove | [Roughing with a plunge into a hollow](../../library/turning/roughingPlunge.md) |
| `G66` | Plunging a groove | [Wide groove in separate plunges](../../library/turning/grooveMultiPlunge.md) |
| `G81` | Drilling | [Drill](../../library/holes/drill.md) |
| `G82` | Drilling with a wait | [Drill, wait at the bottom](../../library/holes/drillDwell.md) |
| `G83` | Peck drilling, all the way out | [Peck drilling, full retract](../../library/holes/peckDrilling.md), [Peck drilling, first peck its own size](../../library/holes/peckFirstDifferent.md), [Peck drilling, each peck smaller](../../library/holes/peckShrinking.md) |
| `G84` | Tapping | [Rigid tapping](../../library/holes/rigidTapping.md) |
| `G85` | Reaming | [Bore or ream, feed out at its own feed](../../library/holes/boringFastOut.md) |
| `G86` | Boring, spindle stopped at an angle | [Fine boring](../../library/holes/fineBoring.md) |
| `G87` | Drilling with chip breaking | [Chip break by waiting](../../library/holes/chipBreakDwell.md), [Chip break, each peck smaller](../../library/holes/chipBreakShrinking.md), [Peck drilling, chip break](../../library/holes/highSpeedPeck.md) |
| `G88` | Boring and facing | [Bore, then face the bottom by hand](../../library/holes/boreAndFace.md) |
| `G89` | Boring with a wait | [Bore, wait, feed out](../../library/holes/dwellBoring.md) |

## Why KAIJU doesn't support them

- **NUM's words can have two letters.** `ER` is the height to rapid to, `EH` the height where cutting starts, `EF` a wait or a second feed, `ES` a number of pecks, `EP` how far to back off. KAIJU reads one letter and a number, and skips these.
- **The shape is named by two `N` words.** In `G64 N10 N80` the shape runs from line `N10` to line `N80`. KAIJU's cycles look for `P` and `Q`.
- **`F` and `S` can mean something else.** In `G33`, `F` is the number of starts and `S` the number of passes.
- **`G66` needs a second tool offset** for the width of the cutter, from a table KAIJU doesn't have.

The words are the same on a NUM mill, so its hole cycles, and `G45` and `G46` for pockets, aren't supported either.

## What you see instead

KAIJU has no NUM preset, so another machine's meaning is used. **Don't trust that drawing.** The line below is pecking with four pecks and a wait. A FANUC lathe's `G83` draws it as one straight hole, and says nothing about the two words it skipped.

For the same reason, don't give a NUM code one of the other makers' cycles on the **Cycles** tab: the moves would be wrong without a warning.

```gcode
G21 G18
G97 S800 M3
G0 X0 Z5.
G83 X0 Z-20. ES4 EF1.5 F0.1
G80
G0 X100. Z100.
M2
```

## Commands by machine

| Control | Code |
| --- | --- |
| NUM Flexium, NUM 1020 to 1060 | The codes above |
