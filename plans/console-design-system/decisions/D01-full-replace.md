# Full replace without a compatibility layer

## Context

Projects has two design layers: a partial copy of Console's design system and about 40 Projects-only wrappers (`src/design-system/**/projects-*.tsx`, `stat-block`, `status-dot`, `entity-chip` and others) that 587 files import. Projects is pre-launch, and the repository rules forbid adapters and compatibility re-exports.

## Decision

The owner chose a full replace on 2026-12-01. Console's `src/design-system/` is copied in full. Every screen moves onto Console's components, and the Projects-only wrappers and `theme/projects.css` and `theme/lists.css` are deleted. A Projects-only component survives only when Console has no equivalent and it is domain-specific, such as `work-item-icon`. It is then renamed without the `projects-` prefix and moved into a feature or `src/components/patterns` folder.

## Rationale

One design system, with no second set of names to learn and no drift between the two.

## Alternatives considered

- Sync tokens and fill the gaps, keeping the wrappers. Rejected by the owner.
- Tokens and theme only. Rejected by the owner.

## Consequences

Phases 2 and 3 touch most UI files. Review is by folder, against Console's DESIGN.md rules.
