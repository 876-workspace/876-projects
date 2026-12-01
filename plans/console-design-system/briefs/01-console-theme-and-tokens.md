# Console theme and tokens

Phase 1 of plans/console-design-system (PROJ-242).

## Objective

Make Projects' theme layer identical to Console's, so later phases can copy components without restyling them.

## Scope

- `src/design-system/theme/`, `src/app/globals.css`, the `/design` gallery route if Console has one, and any CSS that reads the old Projects-only theme names.

## Requirements

1. Copy Console's `theme/` files: `tokens.css`, `tokens.json`, `theme.css`, `components.css`, `bridge.css`, `phone.css`, `sidebar.css` and their tests (`theme-tokens.test.ts`, `no-raw-colours.test.ts`). Replace the drifted Projects copies.
2. Copy `primitives/tone.ts` and its tests if they differ, since `components.css` depends on them.
3. Fold anything in `theme/projects.css` and `theme/lists.css` that Console's files already cover into nothing, and move what remains (rules for Projects-only screens) into the feature or pattern stylesheet that owns them. Delete both files and update `src/app/globals.css`.
4. Point `bridge.css` at the shared token names Projects' copy of `@876/ui` (`src/components/ui/876.css`, `876-themes.css`) uses, so shared screens follow the Console theme.
5. Rename every use of a Projects-only token or utility class that no longer exists to Console's name. Search `src`, `packages` and `apps` for the old names.
6. Add Console's `/design` gallery page if it exists in Console, limited to the theme (tokens, tones, type). Later phases extend it.
7. Take light and dark Playwright screenshots of the home page, the Issues list and one Run detail page before and after, at deviceScaleFactor 1, and keep them in `plans/console-design-system/reports/01-screenshots/`.

## Out of scope

Components and layouts (Phases 2 and 3).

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
| Token parity | `theme-tokens.test.ts` and `no-raw-colours.test.ts` pass |

## Deliverables

- The changed files.
- Report `plans/console-design-system/reports/01-console-theme-and-tokens.md` using the Report template (Summary, Changes, Changed files, Verification, Deviations, Known limitations, Follow-up actions).
