# Console's adaptive Decisions apply to Projects unchanged

## Context

`plans/adaptive-console/decisions/` (876-workspace/876, commit `042d6cbb7`) holds D02 to D14: no mobile UI framework, size classes with a server hint instead of `useIsMobile`, intent-based overlays, actions as descriptors, compound components first, document scroll on phones, one phone top bar, structure separate from look, a lite performance tier, back closes overlays, phone lists that load on scroll, More as a bottom sheet, and signed-in page tests from a saved session.

## Decision

All of them apply to Projects as written. Workers read them from the Console plan at that commit (`git show 042d6cbb7:plans/adaptive-console/decisions/<file>` in 876-workspace/876, or the copy Phase 1 places in `plans/projects-adaptive-layer/reference/console-decisions/`). Where Projects needs something else, it is a new Decision in this plan.

## Rationale

Same components, same rules. Reopening them per app would undo the point of copying.

## Consequences

Phase 1 copies the Console Decisions into `reference/console-decisions/` so Duet, which reads only this repository, can see them.
