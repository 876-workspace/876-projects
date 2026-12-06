## Summary

The portfolio table and board display project marks beside project names.

## Changes

Both layouts use the existing ProjectMark component for image logos and fallback marks. The portfolio service already uses the shared project serializer and the SDK portfolio schema includes the project identity through projectSchema, so neither needed a change.

## Changed files

- `src/features/projects/portfolio/projects-portfolio-view.tsx`
- `src/features/projects/portfolio/projects-portfolio-view.test.tsx`
- `plans/projects-list-marks/reports/01-portfolio-project-marks.md`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --config.verify-deps-before-run=false exec vitest run src/features/projects/portfolio` | Observed: passed, 1 file and 4 tests. |
| `pnpm --config.verify-deps-before-run=false exec prettier --write src/features/projects/portfolio/projects-portfolio-view.tsx src/features/projects/portfolio/projects-portfolio-view.test.tsx` | Observed: passed. |
| `git diff --check` | Observed: passed. |
| `git status --short --branch` | Observed: the two portfolio files are modified and the existing plan folder is untracked. |
| Phone-width visual check | Not run: no browser verification was performed. |
| Build, full typecheck and full test suite | Not run: Brief excludes heavy commands. |

## Deviations

The initial pnpm formatter invocation failed because dependency verification attempted an interactive modules purge. Disabling dependency verification for the scoped commands allowed use of the existing dependencies.

## Known limitations

ProjectMark has no decorative option, so its existing accessible name remains alongside the project link, as directed by the Brief. Phone-width layout needs visual verification. The docs.check workflow identified open feature and module page requirements; the Brief excludes docs files and the broader pages belong to the orchestrator. No documentation was published.
