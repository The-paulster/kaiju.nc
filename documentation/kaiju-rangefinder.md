# KAIJU Rangefinder

**Sources:** `src/kaijuRangefinder/`

## Responsibility

Rangefinder selects meaningful spans in the active editor: the current or
chosen tool range, a range between N labels, or the current N block. It owns
selection UI and its N-label item/span helpers.

## Connections

- Uses `MetaToolModel` for tool ranges.
- Uses `MetaTextRanges` while recognizing N labels.

## Boundary

Rangefinder selects; it does not parse tools or produce reports. Sense owns
label navigation and hovers.
