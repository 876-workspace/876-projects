# Lite performance tier

## Context
Many target users run low-cost Android phones. Console uses `backdrop-filter` blur on the dock, back button, capsule and menus.

## Decision
`data-perf="lite"` when Save-Data is on, `navigator.deviceMemory <= 4`, or the user turns on Reduce visual effects (Phase 9). In lite: opaque surfaces, no blur, lighter shadows, shorter motion. Function never depends on an effect.

## Rationale
Blur is expensive on weak GPUs and is decoration.

## Alternatives considered
No tier: the slowest devices pay for effects they cannot draw smoothly.

## Consequences
All translucency goes through effect tokens (D09) so one attribute switches it.
