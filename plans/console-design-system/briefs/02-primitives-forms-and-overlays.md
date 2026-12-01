# Console primitives, forms and overlays

Phase 2 of plans/console-design-system (PROJ-242). Depends on Phase 1.

## Objective

Copy Console's `primitives/`, `forms/` and `overlays/` modules into Projects, move every screen onto them, and delete the Projects-only versions (decision D01).

## Scope

- `src/design-system/primitives/`, `src/design-system/forms/`, `src/design-system/overlays/`, `src/design-system/surfaces/`, and every file in `src/`, `packages/` and `apps/` that imports a module this phase replaces.

## Requirements

1. Copy every Console module in `primitives/`, `forms/` and `overlays/` with its test, keeping paths and exports.
2. Replace these Projects modules with their Console equivalents and delete them: `primitives/projects-button`, `projects-card`, `projects-field-label`, `projects-filter-chip`, `projects-filter-select`, `projects-input`, `projects-menu`, `projects-native-select`, `projects-section-header`, `projects-section-heading`, `projects-segmented-control`, `projects-switch`, `projects-textarea`; `forms/projects-form-row`; `overlays/projects-command-menu`, `projects-dialog`, `projects-popover`, `projects-sheet`; `surfaces/callout`, `projects-empty-state`, `projects-notice`, `projects-skeleton`. Console's equivalents of the `surfaces` modules live in `data/` (`callout`, `empty`, `skeleton`); copy those in this phase.
3. For a Projects module with no Console equivalent (such as `projects-filter-href` or `entity-chip`), keep the behaviour, drop the `projects-` prefix and move it next to its users in `src/components/patterns/` or a feature folder. List each one in the report.
4. Update every importer. Map props where APIs differ; don't add a wrapper that keeps the old API.
5. Extend the `/design` gallery with the copied primitives, forms and overlays.

## Out of scope

`data/`, `layout/` and `navigation/` modules (Phase 3).

## Constraints

- Work only in `/root/wt/projects-design-system` (branch `feat/console-design-system`). Do not commit, push or open a pull request; the orchestrator commits after review.
- Source of truth: `/root/projects/876/apps/console/src/design-system/` and `/root/projects/876/apps/console/DESIGN.md`. Read DESIGN.md and `src/design-system/README.md` there before starting. Do not edit the 876 repository.
- Read the Projects rules for the paths you change first: `.agents/rules/frontend/index.md` and the rows it points to.
- Keep Console file paths, module names and exports (decision D02). Map 876 package imports to Projects equivalents: `@876/core/utils` to `@/lib/utils`, `@876/ui/*` to `@/components/ui/*`. Copy a small missing module in only when Projects has no equivalent, and list it in the report.
- Pre-launch rules: no compatibility re-exports, aliases or adapters. Delete what you replace.
- Components read tokens only: no raw Tailwind palette colours, no hex, no `dark:` colour overrides.
- Use pnpm only. Run typecheck and tests through the repository scripts (they go through `scripts/heavy.mjs`). Run tests scoped to the folders you changed, not the whole suite.
- Use only data the Projects API already returns. Never invent a metric or placeholder value (decision D03).
- If you run out of quota or time, stop cleanly and write an interrupted report listing done and remaining folders.

## Verification

Report each check with its real result, or as not run with the reason:

| Check | Command |
| --- | --- |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Scoped web tests | `pnpm test:web <changed folders>` |
| No old imports | `grep -rE "design-system/(primitives|forms|overlays|surfaces)/projects-" src packages apps` returns nothing |

## Deliverables

- The changed files.
- Report `plans/console-design-system/reports/02-primitives-forms-and-overlays.md`, including a table of every replaced module, its Console replacement and the number of importers changed.
