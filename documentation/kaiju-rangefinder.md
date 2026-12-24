# KAIJU Rangefinder

**Sources:** `src/kaijuRangefinder/`

## Responsibility

Rangefinder selects meaningful spans in the active editor: the current or
chosen tool range, a range between N labels, or the current N block. It owns
selection UI and its N-label item/span helpers.

## Connections

- Uses `MetaToolModel` for tool ranges.
- Uses `MetaSubprograms` (`createLabelReader`, `maskProgramLines`) to recognize N labels, and
  `MetaMachineMode` for whether `;` starts a comment. A label may follow `/`; the N of a
  parameter written by `G10 L50`/`L52` is none.

## Boundary

Rangefinder selects; it does not parse tools or produce reports. Sense owns
label navigation and hovers.
