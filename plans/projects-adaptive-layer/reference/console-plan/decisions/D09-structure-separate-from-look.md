# Structure separate from look

## Context
The owner's purpose for this plan is to make the coming overhaul of Console's look easy (2026-12-15). Today spacing, radii, blur and sizes are spread across `phone.css`, component class strings and arbitrary Tailwind values such as `rounded-[22px]` and `pr-26`.

## Decision
Adaptive components carry structure and behaviour only. Every visual value they use is a token in `theme/tokens.css` (and `tokens.json`), grouped as: chrome (bar, capsule, dock), overlay (radii, detents, scrim, popover origin), list (row heights, gutters), record (hero, quick actions), motion (durations, easings) and effects (blur, translucency, shadow). Components use `.ds-*` recipes or token-backed Tailwind names, never arbitrary values. A test fails on arbitrary pixel values in `design-system/adaptive/**`.

## Rationale
The redesign then edits tokens and recipes in one place and every page follows.

## Alternatives considered
Restyle while restructuring: mixes two reviews and doubles the work.

## Consequences
This plan does not redesign Console's look. It fixes spacing and alignment defects where the new components replace old ones, and leaves colours and type as they are.
