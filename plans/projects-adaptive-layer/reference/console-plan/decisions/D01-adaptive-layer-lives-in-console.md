# Where the adaptive layer lives

## Context
The owner's draft put the adaptive layer in `@876/ui`, shared with Invoice. The owner has since decided Console goes first as an experiment and Invoice keeps its current style for now (2026-12-15). Console's design system is Console-only (`apps/console/DESIGN.md`), and 876 Projects carries a near-identical copy of it in its own open-source repository.

## Decision
Build the layer in `apps/console/src/design-system/adaptive/`, inside Console's design system. It imports nothing from `app/`, `features/` or `lib/` (only `@876/core/utils`, `@876/ui/icons`, Base UI, React, Next and other `design-system/` modules), contains no "876" or "Console" strings in component code, and reads only tokens. Promotion into `@876/ui` happens in a later plan if Invoice adopts it (INV-548).

## Rationale
The experiment must not change Invoice. Keeping the layer brand-neutral and free of app imports keeps promotion a file move, and lets 876 Projects copy it as source.

## Alternatives considered
Build in `@876/ui` now: every change would risk Invoice and needs Invoice review. Build in each page: the problem this plan removes.

## Consequences
`@876/ui/hooks/use-mobile` stays as it is for Invoice; Console stops importing it (D03). Shared `@876/ui/phone-list` pieces may be reused by Console, and additive options added to them must not change Invoice behaviour.
