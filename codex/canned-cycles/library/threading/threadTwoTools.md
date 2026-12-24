# Two tools on one thread, by turns

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![Two turrets cut the same groove. One takes the odd passes, the other the even ones.](threadTwoTools.svg)

1. Both programs give the same cycle. The turrets wait until both are ready.
2. Tool 1 cuts the first pass.
3. Tool 2 follows in the same groove, one pass deeper.

They go on by turns, tool 1 with the odd passes and tool 2 with the even ones. Both make the finishing passes.

The blue passes are tool 2's.

`G76.1` in the same manual is different: each tool cuts a thread of its own at the same time.

**In KAIJU:** [Threads at once from several turrets, one-line format - Mitsubishi](../../lathe/mitsubishi/thread_two_tools_cycle_mitsubishi.md) `G76.1`

**Not supported in KAIJU yet, and why:** [One thread, two turrets by turns - Mitsubishi](../../lathe/mitsubishi/thread_by_turns_cycle_mitsubishi.md) `G76.2`

## Known to use this style

| Control | Code | Where it's described |
| --- | --- | --- |
| Mitsubishi lathe | `G76.2` | p. 802 |

Drawn by KAIJU from the description in Mitsubishi M800/M80 lathe manual, IB-1501275-U, p. 802. [All manuals](../manuals.md)
