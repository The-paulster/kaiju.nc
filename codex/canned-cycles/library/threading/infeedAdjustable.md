# Infeed with adjustable shrinking

[All pictures](../README.md) | [Canned cycle Codex](../../README.md)

![One number sets anything between equal passes and equal chip area.](infeedAdjustable.svg)

- Cut the first pass, J deep.
- Work out each later depth from R: 1.0 gives equal steps, 2.0 gives equal area.
- Repeat to the full depth K, then make H spring passes.

With `G7`, J and K are on the diameter.

**In KAIJU:** [Threading in passes - grblHAL](../../lathe/grblhal/thread_passes_cycle_grblhal.md) `G76`, [Threading in passes - LinuxCNC](../../lathe/linuxcnc/thread_passes_cycle_linuxcnc.md) `G76`

## Known to use this style

| Control | Code | Words | Where it's described |
| --- | --- | --- | --- |
| LinuxCNC | `G76` | `R` degression, `Q` infeed angle, `J` first cut, `K` full depth, `H` spring passes | web page |

Drawn by KAIJU from the description in LinuxCNC G-code reference, web page. [All manuals](../manuals.md)
