# Video layouts follow Console tokens and real data

## Context

The owner's reference video shows five dense dashboard layouts (summarised in `research/video-layouts.md`). They use their own colours and sample data.

## Decision

The video gives structure only: panes, lanes, density and interactions. Colour, type, spacing, tones and charts follow Console's DESIGN.md rules: seven tones, blue as the one accent, hatch only for estimates, and the insight gradient at most once per page. Every number shown comes from an existing Projects API field. A layout element whose data doesn't exist is left out and listed as a follow-up action, never filled with a placeholder.

## Rationale

The owner asked for Console's design system and for inspiration from the video, not a copy of the video. Console rule 14 forbids invented metrics.

## Consequences

Some video elements, such as the context-window grid and token-speed cards, may wait for API fields.
