# My Work layout is a personal saved view of sections and insights

## Context

Owner, 2026-12-15: people should be able to arrange My Work as they do in Invoice, where customizable dashboards (INV-479) let a contractor swap default insights for project insights. Projects already has personal dashboards: a `SavedView` with `subjectType = 'dashboard'`, an insight catalog and an edit mode (`sdk/src/dashboards.ts`, `src/features/insights/**`).

## Decision

- The Today view's layout is a `SavedView` with `subjectType = 'my-work'`, one per person, holding an ordered list of **blocks**. A block is either a My Work section (`needs-you`, `in-progress`, `delegated`, `due`, `agenda`, `completed-today`, `next-issues`) or an insight tile from the existing catalog (same tile schema as dashboards).
- Edit mode reuses the dashboard editor: add, remove, move, size, plus "Reset to default". Drag and drop on desktop if the dashboard editor has it by then; otherwise move up and down.
- No saved view means the default layout (D06 order). An invalid block is dropped and named, as dashboards already do.
- Home uses the same block model later (a later Issue). That Issue reuses this work rather than starting fresh.

## Alternatives considered

A new layout table: duplicates SavedView. Reusing `subjectType = 'dashboard'`: mixes section blocks into the dashboard catalog and would let a Home dashboard hold My Work sections without a scope.

## Consequences

The block schema lives next to the dashboard schema in the SDK. The insight catalog is shared, not copied.
